import { Capacitor, registerPlugin } from '@capacitor/core';

export type TargetUpdate = {
  branch: string;
  sha: string;
  runNumber: number;
  createdAt: string;
  downloadUrl: string;
  digest: string;
};

type NativeInstallResult = { available: boolean; status?: number; message?: string; timestamp?: number };
type NativeUpdater = {
  getInstalledVersionCode(): Promise<{ versionCode: number }>;
  installFromUrl(options: { url: string; sha256: string }): Promise<{ status: 'installer-opened' | 'permission-required' }>;
  getLastInstallResult(): Promise<NativeInstallResult>;
};

const NativeUpdater = registerPlugin<NativeUpdater>('TargetUpdater');
const API = 'https://api.github.com/repos/som76377-alt/Target';
const RELEASE_TAG = 'target-latest';
const CURRENT_SHA = import.meta.env.VITE_BUILD_SHA ?? 'development';
const ENABLED = import.meta.env.VITE_UPDATER_ENABLED === 'true';

type Release = { tag_name: string; body: string | null };

async function github<T>(path: string): Promise<T> {
  const response = await fetch(API + path, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    cache: 'no-store'
  });
  if (!response.ok) {
    if (response.status === 403 || response.status === 429) throw new Error('GitHub rate limit reached. Try again later.');
    throw new Error(`GitHub returned ${response.status}.`);
  }
  return response.json() as Promise<T>;
}

function releaseField(body: string, name: string): string | null {
  const line = body.split(/\r?\n/).find(item => item.startsWith(name + '='));
  return line ? line.slice(name.length + 1).trim() : null;
}

export function parseTargetRelease(
  release: Release,
  currentBuildNumber: number,
  currentSha: string
): TargetUpdate | null {
  if (release.tag_name !== RELEASE_TAG || !release.body) return null;

  const sha = releaseField(release.body, 'sha');
  const branch = releaseField(release.body, 'branch');
  const builtAt = releaseField(release.body, 'builtAt');
  const runNumberText = releaseField(release.body, 'runNumber');
  const digest = releaseField(release.body, 'sha256');
  const downloadUrl = releaseField(release.body, 'assetUrl');
  const runNumber = Number(runNumberText);
  const expectedAsset = /^https:\/\/github\.com\/som76377-alt\/Target\/releases\/download\/target-build-\d+\/Target-\d+-[0-9a-f]{7}\.zip$/i;
  const timestamp = builtAt ? Date.parse(builtAt) : 0;

  if (!sha || !/^[0-9a-f]{40}$/i.test(sha) || !branch || !timestamp ||
      !Number.isSafeInteger(runNumber) || runNumber < 1 ||
      !digest || !/^[0-9a-f]{64}$/i.test(digest) ||
      !downloadUrl || !expectedAsset.test(downloadUrl) ||
      runNumber <= currentBuildNumber || sha === currentSha) return null;

  return { branch, sha, runNumber, createdAt: builtAt!, downloadUrl, digest: digest.toLowerCase() };
}

export async function findTargetUpdate(): Promise<TargetUpdate | null> {
  if (!ENABLED || !Capacitor.isNativePlatform()) return null;
  const [release, installed] = await Promise.all([
    github<Release>(`/releases/tags/${RELEASE_TAG}`),
    NativeUpdater.getInstalledVersionCode()
  ]);
  // Android's installed package versionCode is authoritative. The WebView/PWA
  // bundle can be cached independently, so Vite build metadata is not reliable
  // for deciding whether the APK itself has already been updated.
  return parseTargetRelease(release, installed.versionCode, CURRENT_SHA);
}
export async function getLastInstallResult(): Promise<NativeInstallResult | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const result = await NativeUpdater.getLastInstallResult();
  return result.available ? result : null;
}

export async function installTargetUpdate(update: TargetUpdate) {
  if (!Capacitor.isNativePlatform()) throw new Error('APK updates are available in the Android app.');
  return NativeUpdater.installFromUrl({ url: update.downloadUrl, sha256: update.digest });
}

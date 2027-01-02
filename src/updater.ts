import { Capacitor, registerPlugin } from '@capacitor/core';

export type TargetUpdate = {
  branch: string;
  sha: string;
  createdAt: string;
  downloadUrl: string;
  digest: string;
};

type NativeInstallResult = { available: boolean; status?: number; message?: string; timestamp?: number };

type NativeUpdater = {
  installFromUrl(options: { url: string; sha256: string }): Promise<{ status: 'installer-opened' | 'permission-required' }>;
  getLastInstallResult(): Promise<NativeInstallResult>;
};

const NativeUpdater = registerPlugin<NativeUpdater>('TargetUpdater');
const API = 'https://api.github.com/repos/som76377-alt/Target';
const RELEASE_TAG = 'target-latest';
const CURRENT_SHA = import.meta.env.VITE_BUILD_SHA ?? 'development';
const BUILT_AT = Date.parse(import.meta.env.VITE_BUILD_CREATED_AT ?? '') || 0;
const ENABLED = import.meta.env.VITE_UPDATER_ENABLED === 'true';

type Release = { tag_name: string; body: string | null; assets: { name: string; browser_download_url: string }[] };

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

export async function findTargetUpdate(): Promise<TargetUpdate | null> {
  if (!ENABLED || !Capacitor.isNativePlatform()) return null;
  const release = await github<Release>(`/releases/tags/${RELEASE_TAG}`);
  if (release.tag_name !== RELEASE_TAG || !release.body) return null;

  const sha = releaseField(release.body, 'sha');
  const branch = releaseField(release.body, 'branch');
  const builtAt = releaseField(release.body, 'builtAt');
  const digest = releaseField(release.body, 'sha256');
  const asset = release.assets.find(item => item.name === 'Target-latest.zip');
  const timestamp = builtAt ? Date.parse(builtAt) : 0;

  if (!sha || !/^[0-9a-f]{40}$/i.test(sha) || !branch || !timestamp ||
      !digest || !/^[0-9a-f]{64}$/i.test(digest) ||
      !asset || asset.browser_download_url !== 'https://github.com/som76377-alt/Target/releases/download/target-latest/Target-latest.zip' ||
      sha === CURRENT_SHA || timestamp <= BUILT_AT) return null;

  return { branch, sha, createdAt: builtAt!, downloadUrl: asset.browser_download_url, digest: digest.toLowerCase() };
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

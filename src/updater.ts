import { Capacitor, registerPlugin } from '@capacitor/core';

export type TargetUpdate = {
  branch: string;
  sha: string;
  createdAt: string;
  downloadUrl: string;
  digest: string;
};

type NativeUpdater = {
  installFromUrl(options: { url: string; sha256: string }): Promise<{ status: 'installer-opened' | 'permission-required' }>;
};

const NativeUpdater = registerPlugin<NativeUpdater>('TargetUpdater');
const API = 'https://api.github.com/repos/som76377-alt/Target';
const WORKFLOW = 'ci.yml';
const CURRENT_SHA = import.meta.env.VITE_BUILD_SHA ?? 'development';
const ENABLED = import.meta.env.VITE_UPDATER_ENABLED === 'true';
const BUILT_AT = Date.parse(import.meta.env.VITE_BUILD_CREATED_AT ?? '') || 0;

type Branch = { name: string };
type Run = { id: number; head_sha: string; created_at: string; status: string; conclusion: string };
type Artifact = { name: string; expired: boolean; archive_download_url: string; digest?: string };

async function github<T>(path: string): Promise<T> {
  const response = await fetch(API + path, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(response.status === 403 ? 'GitHub rate limit reached. Try again later.' : `GitHub returned ${response.status}.`);
  return response.json() as Promise<T>;
}

export async function findTargetUpdate(): Promise<TargetUpdate | null> {
  if (!ENABLED || !Capacitor.isNativePlatform()) return null;
  const branches = await github<Branch[]>('/branches?per_page=100');
  const candidates: TargetUpdate[] = [];
  // Query branches independently so one stale or protected branch cannot hide another.
  const results = await Promise.allSettled(branches.map(async branch => {
    const runs = await github<{ workflow_runs: Run[] }>(
      `/actions/workflows/${WORKFLOW}/runs?branch=${encodeURIComponent(branch.name)}&event=push&status=success&per_page=1`
    );
    const run = runs.workflow_runs.find(item => item.status === 'completed' && item.conclusion === 'success');
    if (!run || run.head_sha === CURRENT_SHA || Date.parse(run.created_at) <= BUILT_AT) return;
    const artifacts = await github<{ artifacts: Artifact[] }>(`/actions/runs/${run.id}/artifacts`);
    const artifact = artifacts.artifacts.find(item => item.name === 'Target-signed-APK' && !item.expired && item.digest?.startsWith('sha256:'));
    if (!artifact) return;
    candidates.push({
      branch: branch.name, sha: run.head_sha, createdAt: run.created_at,
      downloadUrl: artifact.archive_download_url, digest: artifact.digest!.slice('sha256:'.length)
    });
  }));
  if (results.every(result => result.status === 'rejected')) {
    throw new Error('Could not check GitHub branches. Check your connection and try again.');
  }
  candidates.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return candidates[0] ?? null;
}

export async function installTargetUpdate(update: TargetUpdate) {
  if (!Capacitor.isNativePlatform()) throw new Error('APK updates are available in the Android app.');
  return NativeUpdater.installFromUrl({ url: update.downloadUrl, sha256: update.digest });
}

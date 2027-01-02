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
const BUILT_AT = Date.parse(import.meta.env.VITE_BUILD_CREATED_AT ?? '') || 0;
const ENABLED = import.meta.env.VITE_UPDATER_ENABLED === 'true';

type Run = { id: number; head_sha: string; created_at: string; status: string; conclusion: string; head_branch: string };
type Artifact = { name: string; expired: boolean; archive_download_url: string; digest?: string };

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

export async function findTargetUpdate(): Promise<TargetUpdate | null> {
  if (!ENABLED || !Capacitor.isNativePlatform()) return null;

  // GitHub's run-status filter accepts "completed", not "success".
  // Fetch runs across branches once, then inspect successful results locally.
  const response = await github<{ workflow_runs: Run[] }>(
    `/actions/workflows/${WORKFLOW}/runs?event=push&status=completed&per_page=100`
  );
  const candidates = response.workflow_runs
    .filter(run => run.status === 'completed' && run.conclusion === 'success')
    .filter(run => run.head_sha !== CURRENT_SHA && Date.parse(run.created_at) > BUILT_AT)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  // A newer successful run can lack an artifact (for example, retention or upload
  // failure). Continue to older successful runs instead of hiding all updates.
  for (const run of candidates) {
    const artifacts = await github<{ artifacts: Artifact[] }>(`/actions/runs/${run.id}/artifacts`);
    const artifact = artifacts.artifacts.find(item =>
      item.name === 'Target-signed-APK' &&
      !item.expired &&
      typeof item.archive_download_url === 'string' &&
      item.archive_download_url.startsWith('https://api.github.com/repos/som76377-alt/Target/actions/artifacts/') &&
      typeof item.digest === 'string' &&
      /^sha256:[0-9a-f]{64}$/i.test(item.digest)
    );
    if (!artifact) continue;
    return {
      branch: run.head_branch,
      sha: run.head_sha,
      createdAt: run.created_at,
      downloadUrl: artifact.archive_download_url,
      digest: artifact.digest!.slice('sha256:'.length).toLowerCase()
    };
  }
  return null;
}

export async function installTargetUpdate(update: TargetUpdate) {
  if (!Capacitor.isNativePlatform()) throw new Error('APK updates are available in the Android app.');
  return NativeUpdater.installFromUrl({ url: update.downloadUrl, sha256: update.digest });
}

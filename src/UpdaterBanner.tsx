import { useCallback, useEffect, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { ArrowDownToLine, Download, RefreshCw, X } from 'lucide-react';
import { findTargetUpdate, getLastInstallResult, installTargetUpdate, type TargetUpdate } from './updater';
import './updater.css';

export default function UpdaterBanner() {
  const [update, setUpdate] = useState<TargetUpdate | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState('');
  const [hidden, setHidden] = useState(false);

  const check = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return;
    setChecking(true);
    try {
      const lastInstall = await getLastInstallResult().catch(() => null);
      const next = await findTargetUpdate();
      setUpdate(next);
      setHidden(false);
      // Successful package replacement is deliberately silent. Failures remain
      // visible so the user can understand what happened and retry.
      setMessage(lastInstall && lastInstall.status !== 0
        ? `Android could not complete the update (status ${lastInstall.status}): ${lastInstall.message || 'No additional reason was supplied.'}`
        : '');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Update check failed.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check();
    const listener = NativeApp.addListener('appStateChange', state => {
      if (state.isActive) void check();
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, [check]);

  async function install() {
    if (!update || installing) return;
    setInstalling(true);
    setMessage('Downloading and verifying the update… If your connection is weak or temporarily drops, Target will keep retrying automatically. Keep this screen open; you can continue using Target while it downloads.');
    try {
      const result = await installTargetUpdate(update);
      if (result.status === 'permission-required') {
        setMessage('Allow Target to install updates in Android settings, then return and tap Install again.');
      } else {
        setMessage('The verified APK has been staged with Android. Confirm the installation in the system dialog; Target will clear this message after Android completes the update.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not install this update.');
    } finally {
      setInstalling(false);
    }
  }

  if (!Capacitor.isNativePlatform() || (!update && !message)) return null;
  if (hidden && !message) return null;

  return <aside className="target-update" role="status" aria-live="polite">
    <div className="target-update-mark"><ArrowDownToLine size={19}/></div>
    <div className="target-update-content">
      <div className="target-update-eyebrow">TARGET UPDATE</div>
      <strong>{update ? 'A newer build is ready' : 'Update check'}</strong>
      {update && <p>Build #{update.runNumber} from <b>{update.branch}</b> · {update.sha.slice(0, 7)}. Your saved data stays on this device during a normal update.</p>}
      {message && <p className="target-update-message">{message}</p>}
      <div className="target-update-actions">
        {update && <button className="target-update-primary" onClick={() => void install()} disabled={installing}>
          {installing ? <RefreshCw className="target-update-spin" size={15}/> : <Download size={15}/>}
          {installing ? 'Preparing…' : 'Download & install'}
        </button>}
        {!update && <button className="target-update-secondary" onClick={() => void check()} disabled={checking}>
          <RefreshCw size={14} className={checking ? 'target-update-spin' : ''}/> Check again
        </button>}
        <button className="target-update-close" aria-label="Dismiss update" onClick={() => setHidden(true)}><X size={16}/></button>
      </div>
    </div>
  </aside>;
}

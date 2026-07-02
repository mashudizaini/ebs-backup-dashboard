import React, { useState } from 'react';
import {
  Key, ArrowRight, CheckCircle2, XCircle, Copy, Loader2,
  AlertTriangle, Shield, Server as ServerIcon
} from 'lucide-react';
import { Card, Button, Field, Input, Select, Alert } from './ui.jsx';
import { api } from '../lib/api.js';

/**
 * SSH Setup Wizard
 *
 * Flow:
 *   Step 1: Pilih source server (App) & target server (DB)
 *   Step 2: Generate SSH key di source
 *   Step 3: Copy public key ke target (otomatis dengan password sementara,
 *           ATAU manual command kalau user tidak mau kasih password)
 *   Step 4: Test SSH passwordless
 */
export default function SSHSetupWizard({ servers, onClose }) {
  const [step, setStep] = useState(1);
  const [sourceId, setSourceId] = useState(
    servers.find(s => s.role === 'app')?.id || ''
  );
  const [targetId, setTargetId] = useState(
    servers.find(s => s.role === 'db')?.id || ''
  );
  const [targetUser, setTargetUser] = useState('oraprod');
  const [targetPassword, setTargetPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [keyResult, setKeyResult] = useState(null);    // hasil generate-key
  const [copyResult, setCopyResult] = useState(null);  // hasil copy-id
  const [testResult, setTestResult] = useState(null);  // hasil test
  const [copyMode, setCopyMode] = useState('auto');    // auto | manual

  // ----- Actions -----
  const doGenerate = async (overwrite = false) => {
    setBusy(true);
    try {
      const r = await api.post('/ssh-setup/generate-key', {
        source_server_id: parseInt(sourceId),
        key_type: 'rsa',
        key_bits: 4096,
        overwrite,
      });
      setKeyResult(r);
      setStep(3);
    } catch (e) {
      alert('Error: ' + e.message);
    }
    setBusy(false);
  };

  const doCopyId = async () => {
    if (!targetPassword) {
      alert('Isi password target dulu');
      return;
    }
    setBusy(true);
    try {
      const r = await api.post('/ssh-setup/copy-id', {
        source_server_id: parseInt(sourceId),
        target_server_id: parseInt(targetId),
        target_username: targetUser,
        target_password: targetPassword,
      });
      setCopyResult(r);
      setTargetPassword('');  // Clear immediately
      setStep(4);
    } catch (e) {
      alert('Error: ' + e.message);
    }
    setBusy(false);
  };

  const doTest = async () => {
    setBusy(true);
    try {
      const r = await api.post('/ssh-setup/test', {
        source_server_id: parseInt(sourceId),
        target_server_id: parseInt(targetId),
        target_username: targetUser,
      });
      setTestResult(r);
    } catch (e) {
      setTestResult({ ok: false, message: e.message });
    }
    setBusy(false);
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    alert('Copied to clipboard');
  };

  const source = servers.find(s => s.id === parseInt(sourceId));
  const target = servers.find(s => s.id === parseInt(targetId));

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur flex items-center justify-center z-50 p-4 overflow-y-auto">
      <Card className="w-full max-w-3xl p-6 my-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <Key size={20} className="text-amber-400" />
            </div>
            <div>
              <div className="text-lg font-semibold text-slate-100">
                SSH Passwordless Setup
              </div>
              <div className="text-xs text-slate-500">
                Setup SSH key supaya backup APP bisa stream ke server DB tanpa password
              </div>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200">
            ✕
          </button>
        </div>

        {/* Progress dots */}
        <div className="flex items-center justify-between mb-6 px-4">
          {[
            { n: 1, label: 'Pilih Server' },
            { n: 2, label: 'Generate Key' },
            { n: 3, label: 'Install ke Target' },
            { n: 4, label: 'Test' },
          ].map((s, i, arr) => (
            <React.Fragment key={s.n}>
              <div className="flex flex-col items-center gap-1">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                  step >= s.n
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-500'
                }`}>
                  {step > s.n ? <CheckCircle2 size={16} /> : s.n}
                </div>
                <div className={`text-xs ${step >= s.n ? 'text-slate-200' : 'text-slate-600'}`}>
                  {s.label}
                </div>
              </div>
              {i < arr.length - 1 && (
                <div className={`flex-1 h-0.5 mx-2 mb-5 ${
                  step > s.n ? 'bg-amber-500' : 'bg-slate-800'
                }`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* ============ STEP 1: Pilih server ============ */}
        {step === 1 && (
          <div className="space-y-5">
            <Alert variant="info">
              <div className="text-sm">
                Wizard ini akan setup SSH key dari user di source server (mis. <code className="text-xs bg-slate-800 px-1 rounded">applprod@ckd-app</code>)
                supaya bisa SSH passwordless ke user di target server (mis. <code className="text-xs bg-slate-800 px-1 rounded">oraprod@ckd-db</code>).
              </div>
            </Alert>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Source Server (yang punya private key)">
                <Select value={sourceId} onChange={e => setSourceId(e.target.value)}>
                  <option value="">- pilih -</option>
                  {servers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role}) — {s.host}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Target Server (tujuan SSH)">
                <Select value={targetId} onChange={e => setTargetId(e.target.value)}>
                  <option value="">- pilih -</option>
                  {servers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role}) — {s.host}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="col-span-2">
                <Field label="Target Username (user di target yang akan menerima key)">
                  <Input value={targetUser} onChange={e => setTargetUser(e.target.value)}
                         placeholder="oraprod" />
                </Field>
              </div>
            </div>

            {source && target && (
              <Card className="p-4 bg-slate-900/30">
                <div className="text-xs uppercase text-slate-400 mb-2">Flow yang akan di-setup</div>
                <div className="flex items-center justify-around text-sm">
                  <div className="text-center">
                    <ServerIcon size={20} className="mx-auto mb-1 text-amber-400" />
                    <div className="font-mono text-xs text-slate-300">
                      ?@{source.host}
                    </div>
                  </div>
                  <div className="text-center text-xs text-slate-500">
                    SSH passwordless
                    <ArrowRight size={16} className="mx-auto mt-1 text-amber-400" />
                  </div>
                  <div className="text-center">
                    <ServerIcon size={20} className="mx-auto mb-1 text-emerald-400" />
                    <div className="font-mono text-xs text-slate-300">
                      {targetUser}@{target.host}
                    </div>
                  </div>
                </div>
              </Card>
            )}

            <div className="flex justify-end">
              <Button onClick={() => setStep(2)}
                      disabled={!sourceId || !targetId || !targetUser}>
                Lanjut <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        )}

        {/* ============ STEP 2: Generate Key ============ */}
        {step === 2 && (
          <div className="space-y-5">
            <Alert variant="info">
              <div className="text-sm">
                Dashboard akan SSH ke <code className="text-xs bg-slate-800 px-1 rounded">{source?.host}</code> dan jalankan <code className="text-xs bg-slate-800 px-1 rounded">ssh-keygen -t rsa -b 4096</code>.
                Key disimpan di <code className="text-xs bg-slate-800 px-1 rounded">~/.ssh/id_rsa</code> di server source.
                Kalau key sudah ada, akan di-skip (tidak overwrite).
              </div>
            </Alert>

            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}>Kembali</Button>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => doGenerate(true)} disabled={busy}>
                  Force Regenerate
                </Button>
                <Button onClick={() => doGenerate(false)} disabled={busy}
                        icon={busy ? Loader2 : Key}>
                  {busy ? 'Generating…' : 'Generate / Reuse Key'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ============ STEP 3: Install ke Target ============ */}
        {step === 3 && keyResult && (
          <div className="space-y-5">
            <Alert variant={keyResult.status === 'generated' ? 'success' : 'info'}>
              <div className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5" />
                <div className="text-sm">{keyResult.message}</div>
              </div>
            </Alert>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs uppercase text-slate-400">Public Key</div>
                <Button size="sm" variant="ghost" icon={Copy}
                        onClick={() => copyToClipboard(keyResult.public_key)}>
                  Copy
                </Button>
              </div>
              <pre className="bg-slate-950 border border-slate-800 rounded p-3 text-xs
                              text-slate-300 font-mono overflow-x-auto whitespace-pre-wrap break-all">
                {keyResult.public_key}
              </pre>
            </Card>

            <div className="text-sm font-semibold text-slate-200">
              Cara install key ke target server:
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setCopyMode('auto')}
                className={`text-left p-4 rounded-lg border-2 transition-all ${
                  copyMode === 'auto'
                    ? 'bg-amber-500/10 border-amber-500/50'
                    : 'bg-slate-900/30 border-slate-800 hover:border-slate-700'
                }`}>
                <Shield size={18} className={copyMode === 'auto' ? 'text-amber-400' : 'text-slate-400'} />
                <div className="font-semibold text-slate-100 mt-2">Otomatis</div>
                <div className="text-xs text-slate-400 mt-1">
                  Kasih password target 1x. Dashboard inject key ke authorized_keys lalu lupa password.
                </div>
              </button>
              <button onClick={() => setCopyMode('manual')}
                className={`text-left p-4 rounded-lg border-2 transition-all ${
                  copyMode === 'manual'
                    ? 'bg-amber-500/10 border-amber-500/50'
                    : 'bg-slate-900/30 border-slate-800 hover:border-slate-700'
                }`}>
                <Key size={18} className={copyMode === 'manual' ? 'text-amber-400' : 'text-slate-400'} />
                <div className="font-semibold text-slate-100 mt-2">Manual</div>
                <div className="text-xs text-slate-400 mt-1">
                  Anda copy-paste command di server source sendiri. Password tidak masuk dashboard.
                </div>
              </button>
            </div>

            {copyMode === 'auto' && (
              <Card className="p-4 space-y-3">
                <Alert variant="warning">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={14} className="mt-0.5" />
                    <div className="text-xs">
                      Password <code className="bg-slate-800 px-1 rounded">{targetUser}@{target?.host}</code> akan
                      dipakai SEKALI untuk inject key, lalu langsung dihapus dari memory.
                      Tidak disimpan di database manapun.
                    </div>
                  </div>
                </Alert>
                <Field label={`Password ${targetUser}@${target?.host}`}>
                  <Input type="password" value={targetPassword}
                         onChange={e => setTargetPassword(e.target.value)}
                         placeholder="(password sementara, tidak disimpan)" />
                </Field>
                <div className="flex justify-end">
                  <Button onClick={doCopyId} disabled={busy || !targetPassword}
                          icon={busy ? Loader2 : ArrowRight}>
                    {busy ? 'Installing…' : 'Install Key ke Target'}
                  </Button>
                </div>
              </Card>
            )}

            {copyMode === 'manual' && (
              <Card className="p-4 space-y-3">
                <div className="text-sm text-slate-300">
                  SSH ke server source, lalu jalankan command ini:
                </div>
                <div className="relative">
                  <pre className="bg-slate-950 border border-slate-800 rounded p-3 text-xs
                                  text-slate-300 font-mono overflow-x-auto whitespace-pre-wrap">
{`# Di server ${source?.host}, sebagai user yang punya key:
ssh-copy-id -i ~/.ssh/id_rsa.pub ${targetUser}@${target?.host}
# (Akan minta password ${targetUser} 1x)`}
                  </pre>
                  <Button size="sm" variant="ghost" icon={Copy}
                          onClick={() => copyToClipboard(
                            `ssh-copy-id -i ~/.ssh/id_rsa.pub ${targetUser}@${target?.host}`
                          )}
                          className="absolute top-2 right-2">
                    Copy
                  </Button>
                </div>
                <div className="text-xs text-slate-500">
                  Kalau <code>ssh-copy-id</code> tidak ada, pakai cara manual:
                </div>
                <div className="relative">
                  <pre className="bg-slate-950 border border-slate-800 rounded p-3 text-xs
                                  text-slate-300 font-mono overflow-x-auto whitespace-pre-wrap break-all">
{`cat ~/.ssh/id_rsa.pub | ssh ${targetUser}@${target?.host} "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"`}
                  </pre>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => setStep(4)}>
                    Sudah saya jalankan, lanjut Test <ArrowRight size={14} />
                  </Button>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ============ STEP 4: Test ============ */}
        {step === 4 && (
          <div className="space-y-5">
            {copyResult && (
              <Alert variant="success">
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="mt-0.5" />
                  <div className="text-sm">{copyResult.message}</div>
                </div>
              </Alert>
            )}

            <div className="text-sm text-slate-300">
              Verifikasi: SSH dari source ke target tanpa password sekarang.
            </div>

            <div className="flex justify-end">
              <Button onClick={doTest} disabled={busy}
                      icon={busy ? Loader2 : CheckCircle2}>
                {busy ? 'Testing…' : 'Run Test'}
              </Button>
            </div>

            {testResult && (
              <Alert variant={testResult.ok ? 'success' : 'danger'}>
                <div className="flex items-start gap-2">
                  {testResult.ok
                    ? <CheckCircle2 size={16} className="mt-0.5" />
                    : <XCircle size={16} className="mt-0.5" />}
                  <div className="text-sm w-full">
                    <div className="font-semibold mb-1">{testResult.message}</div>
                    {testResult.output && (
                      <pre className="text-xs font-mono bg-slate-950 p-2 rounded mt-2">
                        {testResult.output}
                      </pre>
                    )}
                    {testResult.stderr && (
                      <pre className="text-xs font-mono bg-slate-950 p-2 rounded mt-2 text-rose-300 whitespace-pre-wrap">
                        {testResult.stderr}
                      </pre>
                    )}
                    {testResult.hint && (
                      <div className="text-xs mt-2 opacity-80">{testResult.hint}</div>
                    )}
                  </div>
                </div>
              </Alert>
            )}

            {testResult?.ok && (
              <div className="flex justify-end">
                <Button variant="success" onClick={onClose}>
                  Selesai — tutup wizard
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

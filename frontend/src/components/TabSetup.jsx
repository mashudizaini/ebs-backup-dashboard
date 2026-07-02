import React, { useState } from 'react';
import { Plus, Settings, Trash2, Shield, Key } from 'lucide-react';
import { Card, Button, Field, Input, Select, Textarea, Alert } from './ui.jsx';
import { api } from '../lib/api.js';
import SSHSetupWizard from './SSHSetupWizard.jsx';

const ROLE_COLORS = {
  db: 'bg-sky-500/20 text-sky-300',
  app: 'bg-amber-500/20 text-amber-300',
  synology: 'bg-emerald-500/20 text-emerald-300',
  minio: 'bg-fuchsia-500/20 text-fuchsia-300',
};

export default function TabSetup({ servers, reloadServers }) {
  const [editing, setEditing] = useState(null);
  const [showSSHWizard, setShowSSHWizard] = useState(false);

  const remove = async (id) => {
    if (!confirm('Hapus server ini? Semua credential terkait akan dihapus.')) return;
    try {
      await api.del(`/servers/${id}`);
      await reloadServers();
    } catch (e) { alert(e.message); }
  };

  return (
    <div className="space-y-6">
      <Alert variant="info">
        <div className="text-sm">
          <strong>Setup Awal:</strong> Tambahkan minimal 1 DB server + 1 App server,
          isi credential SSH (recommended: pakai SSH key, bukan password), lalu klik
          Test Connection di setiap server. Synology & MinIO bisa ditambah belakangan
          untuk replikasi.
        </div>
      </Alert>

      {/* SSH Passwordless Wizard launcher */}
      <Card className="p-5 bg-gradient-to-br from-amber-500/5 to-orange-500/5 border-amber-500/20">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <Key size={18} className="text-amber-400" />
            </div>
            <div>
              <div className="font-semibold text-slate-100">SSH Passwordless Setup</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Setup SSH key dari server App ke server DB untuk remote stream backup
              </div>
            </div>
          </div>
          <Button variant="primary" size="sm" icon={Key}
                  onClick={() => setShowSSHWizard(true)}>
            Open Wizard
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm font-semibold text-slate-200">Server Inventory</div>
          <Button size="sm" icon={Plus} onClick={() =>
            setEditing({ name: '', role: 'db', host: '', port: 22, enabled: true })
          }>
            Tambah Server
          </Button>
        </div>

        <div className="space-y-2">
          {servers.length === 0 ? (
            <div className="text-center text-slate-500 py-8 text-sm">
              Belum ada server. Klik "Tambah Server" untuk mulai.
            </div>
          ) : (
            servers.map(s => (
              <div key={s.id}
                   className="flex items-center justify-between p-3 bg-slate-900/50
                              border border-slate-800 rounded-lg gap-4 flex-wrap">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${ROLE_COLORS[s.role]}`}>
                    {s.role}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-100">{s.name}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {s.host}:{s.port}
                      {s.oracle_sid && <span className="ml-2">SID: {s.oracle_sid}</span>}
                      {s.current_fs && <span className="ml-2">FS: {s.current_fs}</span>}
                      {s.share_path && <span className="ml-2">{s.share_path}</span>}
                      {s.bucket && <span className="ml-2">bucket: {s.bucket}</span>}
                    </div>
                  </div>
                  {!s.enabled && (
                    <span className="text-xs bg-slate-700 text-slate-400 px-2 py-0.5 rounded">
                      disabled
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" icon={Settings}
                          onClick={() => setEditing(s)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" icon={Trash2}
                          onClick={() => remove(s.id)}>
                    Hapus
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-start gap-3">
          <Shield size={20} className="text-amber-400 mt-1 flex-shrink-0" />
          <div className="flex-1">
            <div className="text-sm font-semibold text-slate-200 mb-2">
              Master Encryption Key
            </div>
            <div className="text-xs text-slate-400 mb-3">
              Semua credential disimpan terenkripsi dengan Fernet. Master key di-set lewat
              env var <code className="bg-slate-800 px-1.5 py-0.5 rounded">MASTER_KEY</code>.
              Generate sekali di awal, JANGAN commit ke git, JANGAN diubah setelah ada
              credential tersimpan (data lama akan tidak bisa di-decrypt).
            </div>
            <pre className="bg-slate-950 border border-slate-800 rounded p-3 text-xs
                            text-slate-400 font-mono overflow-x-auto">
{`# Generate sekali, paste ke file .env:
docker compose run --rm backend python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`}
            </pre>
          </div>
        </div>
      </Card>

      {editing && (
        <ServerEditor record={editing}
                      onClose={() => setEditing(null)}
                      onSaved={() => { reloadServers(); setEditing(null); }} />
      )}

      {showSSHWizard && (
        <SSHSetupWizard servers={servers}
                        onClose={() => setShowSSHWizard(false)} />
      )}
    </div>
  );
}

// ============================================================
function ServerEditor({ record, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: record.name || '',
    role: record.role || 'db',
    host: record.host || '',
    port: record.port || 22,
    oracle_sid: record.oracle_sid || 'PROD',
    oracle_home: record.oracle_home || '/u01/app/oracle/product/12.1.0/dbhome_1',
    apps_base: record.apps_base || '/u01/install/PROD',
    current_fs: record.current_fs || 'fs2',
    endpoint_url: record.endpoint_url || '',
    bucket: record.bucket || '',
    region: record.region || 'us-east-1',
    share_path: record.share_path || '',
    protocol: record.protocol || 'rsync_ssh',
    notes: record.notes || '',
    enabled: record.enabled !== false,
  });

  const [cred, setCred] = useState({
    cred_type: 'ssh_password',
    username: 'oracle',
    secret: '',
    key_passphrase: '',
  });

  const [busy, setBusy] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const save = async () => {
    if (!form.name || !form.host) {
      alert('Nama dan Host wajib diisi');
      return;
    }
    setBusy(true);
    try {
      const saved = await api.post('/servers', form);
      if (cred.secret && (form.role === 'db' || form.role === 'app')) {
        await api.post('/servers/credentials', {
          server_id: saved.id,
          cred_type: cred.cred_type,
          username: cred.username,
          secret: cred.secret,
          key_passphrase: cred.key_passphrase || null,
        });
      }
      await onSaved();
    } catch (e) { alert('Error: ' + e.message); }
    setBusy(false);
  };

  const test = async () => {
    if (!record.id) {
      alert('Simpan dulu sebelum test connection');
      return;
    }
    setBusy(true);
    try {
      const r = await api.post('/servers/test-connection', { server_id: record.id });
      setTestResult(r);
    } catch (e) {
      setTestResult({ ok: false, error: e.message });
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-3xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="text-lg font-semibold text-slate-100 mb-4">
          {record.id ? 'Edit Server' : 'Tambah Server'}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Nama (unique)">
            <Input value={form.name}
                   onChange={e => setForm({...form, name: e.target.value})}
                   placeholder="DB_PROD" />
          </Field>
          <Field label="Role">
            <Select value={form.role}
                    onChange={e => setForm({...form, role: e.target.value})}>
              <option value="db">Database (Oracle)</option>
              <option value="app">Application (EBS)</option>
              <option value="synology">Synology NAS</option>
              <option value="minio">MinIO Object Storage</option>
            </Select>
          </Field>
          <Field label="Host / IP">
            <Input value={form.host}
                   onChange={e => setForm({...form, host: e.target.value})}
                   placeholder="192.168.1.10"
                   className="font-mono" />
          </Field>
          <Field label="Port (SSH default 22)">
            <Input type="number" value={form.port}
                   onChange={e => setForm({...form, port: parseInt(e.target.value) || 22})} />
          </Field>

          {/* DB-specific */}
          {form.role === 'db' && <>
            <Field label="Oracle SID">
              <Input value={form.oracle_sid}
                     onChange={e => setForm({...form, oracle_sid: e.target.value})} />
            </Field>
            <Field label="ORACLE_HOME">
              <Input value={form.oracle_home}
                     onChange={e => setForm({...form, oracle_home: e.target.value})}
                     className="font-mono text-xs" />
            </Field>
          </>}

          {/* App-specific */}
          {form.role === 'app' && <>
            <Field label="APPS_BASE">
              <Input value={form.apps_base}
                     onChange={e => setForm({...form, apps_base: e.target.value})}
                     className="font-mono text-xs" />
            </Field>
            <Field label="Active Filesystem (R12.2)">
              <Select value={form.current_fs}
                      onChange={e => setForm({...form, current_fs: e.target.value})}>
                <option value="fs1">fs1</option>
                <option value="fs2">fs2</option>
              </Select>
            </Field>
          </>}

          {/* Synology-specific */}
          {form.role === 'synology' && <>
            <Field label="Share Path">
              <Input value={form.share_path}
                     onChange={e => setForm({...form, share_path: e.target.value})}
                     placeholder="/volume1/oracle_backup"
                     className="font-mono text-xs" />
            </Field>
            <Field label="Protocol">
              <Select value={form.protocol}
                      onChange={e => setForm({...form, protocol: e.target.value})}>
                <option value="rsync_ssh">rsync (SSH) — recommended</option>
                <option value="smb">SMB / CIFS</option>
                <option value="nfs">NFS</option>
              </Select>
            </Field>
          </>}

          {/* MinIO-specific */}
          {form.role === 'minio' && <>
            <Field label="Endpoint URL">
              <Input value={form.endpoint_url}
                     onChange={e => setForm({...form, endpoint_url: e.target.value})}
                     placeholder="https://minio.example.com:9000"
                     className="font-mono text-xs" />
            </Field>
            <Field label="Bucket">
              <Input value={form.bucket}
                     onChange={e => setForm({...form, bucket: e.target.value})}
                     placeholder="oracle-ebs-backup" />
            </Field>
            <Field label="Region">
              <Input value={form.region}
                     onChange={e => setForm({...form, region: e.target.value})}
                     placeholder="us-east-1" />
            </Field>
          </>}

          <div className="col-span-2">
            <Field label="Notes (optional)">
              <Input value={form.notes}
                     onChange={e => setForm({...form, notes: e.target.value})}
                     placeholder="Catatan internal..." />
            </Field>
          </div>
        </div>

        {/* Credential section - hanya untuk DB & App (yang perlu SSH) */}
        {(form.role === 'db' || form.role === 'app' || form.role === 'synology') && (
          <div className="mt-6 pt-6 border-t border-slate-800">
            <div className="text-sm font-semibold text-slate-200 mb-3">
              Credentials (akan dienkripsi)
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Tipe Authentication">
                <Select value={cred.cred_type}
                        onChange={e => setCred({...cred, cred_type: e.target.value})}>
                  <option value="ssh_password">SSH Password</option>
                  <option value="ssh_key">SSH Private Key (recommended)</option>
                </Select>
              </Field>
              <Field label="Username">
                <Input value={cred.username}
                       onChange={e => setCred({...cred, username: e.target.value})}
                       placeholder="oracle" />
              </Field>
              <div className="col-span-2">
                <Field label={cred.cred_type === 'ssh_key' ? 'Private Key (PEM format)' : 'Password'}>
                  {cred.cred_type === 'ssh_key' ? (
                    <Textarea value={cred.secret}
                              onChange={e => setCred({...cred, secret: e.target.value})}
                              rows={6}
                              placeholder="-----BEGIN OPENSSH PRIVATE KEY-----..." />
                  ) : (
                    <Input type="password" value={cred.secret}
                           onChange={e => setCred({...cred, secret: e.target.value})} />
                  )}
                </Field>
              </div>
              {cred.cred_type === 'ssh_key' && (
                <div className="col-span-2">
                  <Field label="Key Passphrase (optional, kosongkan jika tidak ada)">
                    <Input type="password" value={cred.key_passphrase}
                           onChange={e => setCred({...cred, key_passphrase: e.target.value})} />
                  </Field>
                </div>
              )}
            </div>
            {record.id && (
              <div className="text-xs text-slate-500 mt-2">
                💡 Credential lama tidak ditampilkan (hanya cipher). Kosongkan kalau tidak mau ubah.
              </div>
            )}
          </div>
        )}

        {testResult && (
          <div className={`mt-4 p-3 rounded-lg text-sm ${
            testResult.ok
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
          }`}>
            {testResult.ok ? (
              <>
                <strong>✓ Connected</strong>
                <pre className="font-mono text-xs mt-2 whitespace-pre-wrap">{testResult.output}</pre>
              </>
            ) : (
              <><strong>✗ Failed:</strong> {testResult.error}</>
            )}
          </div>
        )}

        <div className="mt-6 pt-6 border-t border-slate-800 flex items-center justify-between flex-wrap gap-2">
          {record.id && (form.role === 'db' || form.role === 'app') && (
            <Button variant="secondary" onClick={test} disabled={busy}>
              Test Connection
            </Button>
          )}
          <div className="flex gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose}>Batal</Button>
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Simpan'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

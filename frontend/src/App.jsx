import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity, HardDrive, Database, Server, Calendar,
  Cloud, History, Settings, Shield
} from 'lucide-react';
import { api } from './lib/api.js';

import TabOverview from './components/TabOverview.jsx';
import TabDiskSpace from './components/TabDiskSpace.jsx';
import TabDatabaseBackup from './components/TabDatabaseBackup.jsx';
import TabAppBackup from './components/TabAppBackup.jsx';
import TabSchedule from './components/TabSchedule.jsx';
import TabReplication from './components/TabReplication.jsx';
import TabHistory from './components/TabHistory.jsx';
import TabSetup from './components/TabSetup.jsx';

const TABS = [
  { id: 'overview', label: 'Overview', icon: Activity, component: TabOverview },
  { id: 'disk', label: 'Disk Space', icon: HardDrive, component: TabDiskSpace },
  { id: 'db', label: 'DB Backup', icon: Database, component: TabDatabaseBackup },
  { id: 'app', label: 'App Backup', icon: Server, component: TabAppBackup },
  { id: 'schedule', label: 'Schedule', icon: Calendar, component: TabSchedule },
  { id: 'replication', label: 'Replication', icon: Cloud, component: TabReplication },
  { id: 'history', label: 'History', icon: History, component: TabHistory },
  { id: 'setup', label: 'Setup', icon: Settings, component: TabSetup },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [servers, setServers] = useState([]);
  const [health, setHealth] = useState(null);

  const reloadServers = useCallback(async () => {
    try { setServers(await api.get('/servers')); }
    catch (e) { console.error('reloadServers:', e); }
  }, []);

  useEffect(() => {
    reloadServers();
    api.get('/health').then(setHealth).catch(() => setHealth({ status: 'error' }));
  }, [reloadServers]);

  const ActiveComponent = TABS.find(t => t.id === activeTab)?.component;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/40 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-400
                            to-orange-600 flex items-center justify-center">
              <Shield size={18} className="text-slate-950" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight">
                EBS Backup & Recovery
              </div>
              <div className="text-xs text-slate-500">
                Oracle 12c · EBS R12.2 · DBA Control Center
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="text-slate-500 font-mono">PROD environment</div>
            <div className={`flex items-center gap-1.5 ${
              health?.status === 'ok' ? 'text-emerald-400' : 'text-rose-400'
            }`}>
              <span className={`w-2 h-2 rounded-full ${
                health?.status === 'ok' ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
              }`} />
              {health?.status === 'ok' ? 'API Online' : 'API Offline'}
            </div>
          </div>
        </div>

        <nav className="max-w-7xl mx-auto px-6 flex gap-1 overflow-x-auto">
          {TABS.map(t => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button key={t.id} onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium
                            border-b-2 transition-all whitespace-nowrap ${
                  active
                    ? 'border-amber-500 text-amber-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}>
                <Icon size={16} />
                {t.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {ActiveComponent && (
          <ActiveComponent servers={servers} reloadServers={reloadServers} />
        )}
      </main>

      <footer className="border-t border-slate-800 mt-12 py-4 px-6">
        <div className="max-w-7xl mx-auto text-xs text-slate-500 text-center">
          v1.0.0 · API: {import.meta.env.VITE_API_BASE || '/api/v1'}
        </div>
      </footer>
    </div>
  );
}

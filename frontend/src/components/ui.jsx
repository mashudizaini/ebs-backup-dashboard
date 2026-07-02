import React from 'react';
import { CheckCircle2, XCircle, Loader2, Clock } from 'lucide-react';

export const Card = ({ children, className = '' }) => (
  <div className={`bg-slate-900/50 border border-slate-800 rounded-xl backdrop-blur ${className}`}>
    {children}
  </div>
);

export const Button = ({ children, variant = 'primary', size = 'md', icon: Icon,
                        onClick, disabled, className = '', type = 'button' }) => {
  const variants = {
    primary: 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold',
    secondary: 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700',
    danger: 'bg-rose-600 hover:bg-rose-500 text-white',
    ghost: 'bg-transparent hover:bg-slate-800/50 text-slate-300',
    success: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-base',
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center gap-2 rounded-lg transition-all
                  ${variants[variant]} ${sizes[size]}
                  disabled:opacity-50 disabled:cursor-not-allowed ${className}`}>
      {Icon && <Icon size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
};

export const StatusBadge = ({ status }) => {
  const config = {
    success: { color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', icon: CheckCircle2 },
    failed: { color: 'bg-rose-500/15 text-rose-400 border-rose-500/30', icon: XCircle },
    running: { color: 'bg-sky-500/15 text-sky-400 border-sky-500/30', icon: Loader2 },
    pending: { color: 'bg-amber-500/15 text-amber-400 border-amber-500/30', icon: Clock },
    cancelled: { color: 'bg-slate-500/15 text-slate-400 border-slate-500/30', icon: XCircle },
  }[status] || { color: 'bg-slate-500/15 text-slate-400 border-slate-500/30', icon: Clock };
  const Icon = config.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${config.color}`}>
      <Icon size={12} className={status === 'running' ? 'animate-spin' : ''} />
      {status}
    </span>
  );
};

export const Field = ({ label, children }) => (
  <label className="block">
    <span className="block text-xs uppercase tracking-wider text-slate-400 mb-1">{label}</span>
    {children}
  </label>
);

export const Input = ({ value, onChange, type = 'text', placeholder, className = '' }) => (
  <input type={type} value={value || ''} onChange={onChange} placeholder={placeholder}
    className={`w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2
                text-slate-100 placeholder-slate-500 focus:border-amber-500
                focus:outline-none transition ${className}`} />
);

export const Select = ({ value, onChange, children, className = '' }) => (
  <select value={value || ''} onChange={onChange}
    className={`w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2
                text-slate-100 focus:border-amber-500 focus:outline-none ${className}`}>
    {children}
  </select>
);

export const Textarea = ({ value, onChange, rows = 4, placeholder, className = '' }) => (
  <textarea value={value || ''} onChange={onChange} rows={rows} placeholder={placeholder}
    className={`w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2
                text-slate-100 font-mono text-xs placeholder-slate-500
                focus:border-amber-500 focus:outline-none ${className}`} />
);

export const Checkbox = ({ checked, onChange, label }) => (
  <label className="flex items-center gap-2 cursor-pointer">
    <input type="checkbox" checked={checked} onChange={onChange}
      className="w-4 h-4 accent-amber-500 cursor-pointer" />
    <span className="text-sm text-slate-200">{label}</span>
  </label>
);

export const Alert = ({ children, variant = 'info' }) => {
  const variants = {
    info: 'bg-sky-500/10 border-sky-500/30 text-sky-200',
    warning: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
    danger: 'bg-rose-500/10 border-rose-500/30 text-rose-200',
    success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
  }[variant];
  return (
    <div className={`p-4 rounded-lg border ${variants}`}>
      {children}
    </div>
  );
};

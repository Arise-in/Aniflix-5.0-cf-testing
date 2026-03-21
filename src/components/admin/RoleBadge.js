"use client";

import React from 'react';
import { BadgeCheck, Crown, PencilLine, Shield, ShieldAlert, Sparkles, CheckCircle2, Ban } from 'lucide-react';
import { getRoleBadgeTone, normalizeRole, ROLE_LABELS } from '@/lib/rbac';

const roleIcons = {
  super_admin: Crown,
  admin: Shield,
  moderator: ShieldAlert,
  editor: PencilLine,
  creator: Sparkles,
  user: CheckCircle2,
};

export function RoleBadge({ role, verified = false, banned = false, suspended = false, compact = false }) {
  const normalized = normalizeRole(role);
  const Icon = roleIcons[normalized] || CheckCircle2;

  return (
    <div className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-semibold ${getRoleBadgeTone(normalized)}`}>
      <Icon className="h-3.5 w-3.5" />
      <span>{ROLE_LABELS[normalized] || 'User'}</span>
      {verified && <BadgeCheck className="h-3.5 w-3.5 text-yellow-300" />}
      {suspended && <ShieldAlert className="h-3.5 w-3.5 text-orange-300" />}
      {banned && <Ban className="h-3.5 w-3.5 text-red-300" />}
      {compact ? null : null}
    </div>
  );
}


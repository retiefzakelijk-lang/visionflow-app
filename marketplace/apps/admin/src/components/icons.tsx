'use client';
import {
  Ban, Banknote, Check, CheckCircle2, CircleSlash, Clock, ExternalLink, FileWarning, Flag, HelpCircle, Pause, Play, RefreshCcw,
  RotateCcw, ShieldAlert, ShieldOff, Undo2, UserCheck, XCircle, type LucideIcon,
} from 'lucide-react';

/** Icons addressable by name so server components can configure client action buttons. */
export const ICONS = {
  ban: Ban,
  banknote: Banknote,
  check: Check,
  approve: CheckCircle2,
  slash: CircleSlash,
  clock: Clock,
  external: ExternalLink,
  fileWarning: FileWarning,
  flag: Flag,
  help: HelpCircle,
  pause: Pause,
  play: Play,
  refresh: RefreshCcw,
  restore: RotateCcw,
  alert: ShieldAlert,
  suspend: ShieldOff,
  undo: Undo2,
  assign: UserCheck,
  reject: XCircle,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

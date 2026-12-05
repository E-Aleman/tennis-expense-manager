import { STATUS_LABEL } from '../../domain/rules.ts';
import s from '../ui.module.css';

export type StatusKey = keyof typeof STATUS_LABEL;

export function StatusBadge({ status }: { status: StatusKey }) {
  return <span className={`${s.badge} ${s[`s-${status}`] ?? ''}`}>{STATUS_LABEL[status]}</span>;
}

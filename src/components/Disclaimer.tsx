import { DISCLAIMER } from '../types';

export function Disclaimer({ compact = false }: { compact?: boolean }) {
  return (
    <p className={compact ? 'disclaimer disclaimer-compact' : 'disclaimer'}>
      <strong>Lưu ý:</strong> {DISCLAIMER}
    </p>
  );
}

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export function Pagination({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (p: number) => void }) {
  const t = useTranslations('common');
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <nav aria-label={t('pagination')} className="flex items-center justify-between border-t border-line px-5 py-3 sm:px-6">
      <p className="text-sm text-ink-muted">{t('pageOf', { page, pages })}</p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} leadingIcon={<ChevronLeft className="size-4" aria-hidden />}>{t('previous')}</Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('next')}<ChevronRight className="size-4" aria-hidden /></Button>
      </div>
    </nav>
  );
}

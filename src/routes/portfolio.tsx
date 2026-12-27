import { useState } from "react";
import { createRoute } from "@tanstack/react-router";
import { ChartPie, Plus, RefreshCw, Share2 } from "lucide-react";
import { rootRoute } from "@/routes/__root";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { api, ApiError } from "@/lib/api";
import { usd } from "@/lib/format";
import { useDraft, useSaveDraft } from "@/hooks/use-draft";
import { round2 } from "@shared/totals";
import type { Holding } from "@shared/schema";
import { HoldingsTable } from "@/features/portfolio/components/holdings-table";
import { HoldingForm } from "@/features/portfolio/components/holding-form";
import { StrategyMixBar } from "@/features/portfolio/components/strategy-mix-bar";
import { PerformanceHeatmap } from "@/features/portfolio/components/performance-heatmap";
import { splitCash } from "@/features/portfolio/lib/cash";
import { shareRows } from "@/features/portfolio/lib/share-rows";
import { downloadShareImage } from "@/features/portfolio/lib/share-image";
import { currentYm } from "@/lib/date";
import type { FxResponse, QuoteBatch } from "@/features/portfolio/types";

export const portfolioRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/portfolio",
  component: PortfolioPage,
});

function PortfolioPage() {
  const { data: draft, isPending, isError, refetch } = useDraft();
  const save = useSaveDraft();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Holding | undefined>();
  const [deleting, setDeleting] = useState<Holding | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (isPending) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-16 w-72" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !draft) return <ErrorState message="Couldn't load your portfolio." onRetry={() => refetch()} />;

  const totalUsd = round2(draft.holdings.reduce((acc, h) => acc + h.valueUsd, 0));
  const { invested } = splitCash(draft.holdings);

  const upsert = (holding: Holding, fxRate?: number) => {
    const exists = draft.holdings.some((h) => h.id === holding.id);
    save.mutate({
      ...draft,
      holdings: exists
        ? draft.holdings.map((h) => (h.id === holding.id ? holding : h))
        : [...draft.holdings, holding],
      fxRate: fxRate ?? draft.fxRate,
    });
  };

  async function refreshPrices() {
    // Gated on the whole portfolio, not on `invested`: refresh is also the only place
    // that writes `fxRate`, so a cash-only portfolio must still be able to run it —
    // otherwise the dashboard's "fetch a price on Portfolio" hint points at a dead
    // button and net worth stays stuck at a 1.0000 USD/SGD rate.
    if (!draft || draft.holdings.length === 0 || refreshing) return;
    setRefreshing(true);
    setNote(null);
    try {
      if (invested.length === 0) {
        // Nothing quotable: skip /api/quote entirely rather than sending an empty
        // `symbols=`, which falls through to the single-quote branch and 400s.
        const fx = await api<FxResponse>("/api/fx");
        save.mutate({ ...draft, fxRate: fx.rate });
        return;
      }
      // Cash has no market price — never send it to /api/quote, or it comes back
      // in `failed` and reads as a broken refresh.
      const symbols = invested.map((h) => `${h.ticker}:${h.type}`).join(",");
      const [batch, fx] = await Promise.all([
        api<QuoteBatch>(`/api/quote?symbols=${encodeURIComponent(symbols)}`),
        api<FxResponse>("/api/fx"),
      ]);
      const holdings = draft.holdings.map((h) => {
        const q = batch.quotes.find((q) => q.symbol === h.ticker.toUpperCase() && q.type === h.type);
        return q ? { ...h, priceUsd: q.priceUsd, valueUsd: round2(h.quantity * q.priceUsd), asOf: q.asOf } : h;
      });
      save.mutate({ ...draft, holdings, fxRate: fx.rate });
      const notes: string[] = [];
      if (batch.rateLimited.length > 0) {
        notes.push(`Price limit hit — click Refresh again in ~1 min for: ${batch.rateLimited.join(", ")}`);
      }
      if (batch.failed.length > 0) notes.push(`Couldn't refresh: ${batch.failed.join(", ")}`);
      setNote(notes.length > 0 ? notes.join(" · ") : null);
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : "Refresh failed — try again");
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="PORTFOLIO (USD)"
        title={usd(totalUsd)}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={draft.holdings.length === 0}
              onClick={() => {
                setNote(null);
                downloadShareImage(shareRows(draft.holdings), currentYm())
                  .catch(() => setNote("Couldn't create the share image — try again"));
              }}
            >
              <Share2 className="size-4" /> Share image
            </Button>
            <Button variant="outline" onClick={refreshPrices} disabled={draft.holdings.length === 0 || refreshing}>
              <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} /> Refresh prices
            </Button>
            <Button onClick={() => { setEditing(undefined); setFormOpen(true); }}>
              <Plus className="size-4" /> Add Holding
            </Button>
          </div>
        }
      />
      <StrategyMixBar holdings={draft.holdings} />
      {note && <p className="mb-4 text-sm text-negative">{note}</p>}

      {draft.holdings.length === 0 ? (
        <EmptyState
          icon={ChartPie}
          title="No holdings yet"
          hint="Add a stock, ETF or crypto holding and we'll fetch its latest USD price — or record the cash you have ready to deploy."
          action={<Button onClick={() => { setEditing(undefined); setFormOpen(true); }}><Plus className="size-4" /> Add your first holding</Button>}
        />
      ) : (
        <>
          {invested.length > 0 && <PerformanceHeatmap holdings={invested} />}
          <HoldingsTable
            holdings={draft.holdings}
            filterable
            onEdit={(h) => { setEditing(h); setFormOpen(true); }}
            onDelete={setDeleting}
          />
        </>
      )}

      <HoldingForm open={formOpen} onOpenChange={setFormOpen} initial={editing} onSave={upsert} />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.ticker}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes it from the current draft only — closed months are untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) save.mutate({ ...draft, holdings: draft.holdings.filter((h) => h.id !== deleting.id) });
                setDeleting(undefined);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

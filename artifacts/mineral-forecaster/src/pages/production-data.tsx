import { useState, useMemo } from "react";
import {
  useListProductionData,
  useListMinerals,
  useUpdateProductionRecord,
  useDeleteProductionRecord,
  useBatchUpdateProduction,
  useBatchDeleteProduction,
  getListProductionDataQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { Filter, Pencil, Trash2, CheckSquare, X, Upload } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function ProductionData() {
  const [filterMineral, setFilterMineral] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("actual");

  const mineralIdParam = filterMineral !== "all" ? parseInt(filterMineral, 10) : undefined;
  const dataTypeParam = filterType !== "all" ? filterType : "all";

  const { data: minerals } = useListMinerals();
  const { data: records, isLoading } = useListProductionData(
    { mineralId: mineralIdParam, dataType: dataTypeParam as any },
    { query: { queryKey: getListProductionDataQueryKey({ mineralId: mineralIdParam, dataType: dataTypeParam as any }) } }
  );

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListProductionDataQueryKey() });
  };

  // ── selection ──────────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const sortedRecords = useMemo(
    () =>
      [...(records ?? [])].sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        if (a.month !== b.month) return b.month - a.month;
        return a.mineralId - b.mineralId;
      }),
    [records]
  );

  const selectableIds = sortedRecords.map((r) => r.id);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));
  const someSelected = selected.size > 0;

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(selectableIds));
    }
  };

  const toggleRow = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  // ── single inline edit ────────────────────────────────────────────────────
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState<string>("");

  const updateMutation = useUpdateProductionRecord({
    mutation: {
      onSuccess: () => {
        invalidate();
        setEditingId(null);
        toast({ title: "Record updated" });
      },
      onError: () => toast({ title: "Update failed", variant: "destructive" }),
    },
  });

  const handleInlineSave = (id: number) => {
    const val = parseFloat(editValue);
    if (!isNaN(val)) {
      updateMutation.mutate({ id, data: { value: val } });
    }
  };

  // ── single delete ────────────────────────────────────────────────────────
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const deleteMutation = useDeleteProductionRecord({
    mutation: {
      onSuccess: () => {
        invalidate();
        setDeleteId(null);
        toast({ title: "Record deleted" });
      },
      onError: () => toast({ title: "Delete failed", variant: "destructive" }),
    },
  });

  // ── bulk edit dialog ──────────────────────────────────────────────────────
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkValue, setBulkValue] = useState("");
  const [bulkNotes, setBulkNotes] = useState("");
  const [bulkType, setBulkType] = useState<"" | "actual" | "forecast">("");

  const batchUpdateMutation = useBatchUpdateProduction({
    mutation: {
      onSuccess: (result) => {
        invalidate();
        clearSelection();
        setBulkEditOpen(false);
        setBulkValue(""); setBulkNotes(""); setBulkType("");
        toast({ title: `Updated ${result.updated} record${result.updated !== 1 ? "s" : ""}` });
      },
      onError: () => toast({ title: "Bulk update failed", variant: "destructive" }),
    },
  });

  const handleBulkSave = () => {
    const ids = Array.from(selected);
    const data: { value?: number; dataType?: "actual" | "forecast"; notes?: string | null } = {};
    const val = parseFloat(bulkValue);
    if (!isNaN(val) && bulkValue.trim() !== "") data.value = val;
    if (bulkType !== "") data.dataType = bulkType;
    if (bulkNotes.trim() !== "") data.notes = bulkNotes.trim();
    if (Object.keys(data).length === 0) return;
    batchUpdateMutation.mutate({ ids, data });
  };

  // ── bulk delete ───────────────────────────────────────────────────────────
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const batchDeleteMutation = useBatchDeleteProduction({
    mutation: {
      onSuccess: () => {
        invalidate();
        clearSelection();
        setBulkDeleteOpen(false);
        toast({ title: `Deleted ${selected.size} record${selected.size !== 1 ? "s" : ""}` });
      },
      onError: () => toast({ title: "Bulk delete failed", variant: "destructive" }),
    },
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Production Data</h1>
          <p className="text-muted-foreground mt-1">
            View and edit historical production records. Select rows to edit or delete in bulk.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/import">
            <Upload className="h-4 w-4 mr-2" /> Bulk Import
          </Link>
        </Button>
      </div>

      {/* ── Sticky Action Bar ─────────────────────────────────────────────── */}
      {someSelected && (
        <div className="sticky top-4 z-20 flex items-center gap-3 rounded-lg border border-primary/30 bg-background/95 backdrop-blur px-4 py-3 shadow-lg">
          <CheckSquare className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium text-foreground">
            {selected.size} record{selected.size !== 1 ? "s" : ""} selected
          </span>
          <div className="flex-1" />
          <Button
            size="sm"
            variant="outline"
            onClick={() => { setBulkValue(""); setBulkNotes(""); setBulkType(""); setBulkEditOpen(true); }}
          >
            <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit Selected
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => setBulkDeleteOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete Selected
          </Button>
          <Button size="sm" variant="ghost" onClick={clearSelection}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle>Records Database</CardTitle>
              <CardDescription>
                {sortedRecords.length.toLocaleString()} records
                {someSelected && ` · ${selected.size} selected`}
              </CardDescription>
            </div>
            <div className="flex items-center gap-3">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={filterMineral} onValueChange={(v) => { setFilterMineral(v); clearSelection(); }}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Minerals" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Minerals</SelectItem>
                  {minerals?.map((m) => (
                    <SelectItem key={m.id} value={m.id.toString()}>{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterType} onValueChange={(v) => { setFilterType(v); clearSelection(); }}>
                <SelectTrigger className="w-[130px]">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="actual">Actual</SelectItem>
                  <SelectItem value="forecast">Forecast</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-4">
              {[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : sortedRecords.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground">
              No production records match your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10 pl-4">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={toggleAll}
                        aria-label="Select all"
                      />
                    </TableHead>
                    <TableHead>Mineral</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                    <TableHead>Notes / Model</TableHead>
                    <TableHead className="w-20 text-center">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedRecords.map((r) => {
                    const min = minerals?.find((m) => m.id === r.mineralId);
                    const isEditing = editingId === r.id;
                    const isChecked = selected.has(r.id);

                    return (
                      <TableRow
                        key={r.id}
                        className={isChecked ? "bg-primary/5 hover:bg-primary/10" : undefined}
                        data-state={isChecked ? "selected" : undefined}
                      >
                        <TableCell className="pl-4">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={() => toggleRow(r.id)}
                            aria-label={`Select row ${r.id}`}
                          />
                        </TableCell>

                        <TableCell className="font-medium">
                          <Link href={`/minerals/${r.mineralId}`} className="hover:underline">
                            {min?.name ?? `ID: ${r.mineralId}`}
                          </Link>
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          {MONTHS[r.month - 1]} {r.year}
                        </TableCell>

                        <TableCell>
                          {r.dataType === "actual" ? (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600">Actual</Badge>
                          ) : (
                            <Badge variant="outline" className="text-amber-500 border-amber-500">Forecast</Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-right font-mono">
                          {isEditing ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <Input
                                type="number"
                                className="w-28 h-7 text-right font-mono text-sm"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleInlineSave(r.id);
                                  if (e.key === "Escape") setEditingId(null);
                                }}
                                autoFocus
                              />
                              <Button size="sm" className="h-7 px-2 text-xs" onClick={() => handleInlineSave(r.id)}
                                disabled={updateMutation.isPending}>
                                Save
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditingId(null)}>
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          ) : (
                            <span
                              className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-muted transition-colors"
                              onClick={() => {
                                setEditingId(r.id);
                                setEditValue(r.value.toString());
                              }}
                              title="Click to edit"
                            >
                              {r.value.toLocaleString()}
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="text-muted-foreground text-sm max-w-[220px] truncate" title={r.notes ?? r.modelUsed ?? ""}>
                          {r.modelUsed && (
                            <span className="font-mono text-xs bg-muted px-1 py-0.5 rounded mr-2">{r.modelUsed}</span>
                          )}
                          {r.notes}
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              title="Edit value"
                              onClick={() => {
                                setEditingId(r.id);
                                setEditValue(r.value.toString());
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              title="Delete"
                              onClick={() => setDeleteId(r.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Bulk Edit Dialog ─────────────────────────────────────────────── */}
      <Dialog open={bulkEditOpen} onOpenChange={setBulkEditOpen}>
        <DialogContent className="sm:max-w-md" aria-describedby="bulk-edit-desc">
          <DialogHeader>
            <DialogTitle>Edit {selected.size} Record{selected.size !== 1 ? "s" : ""}</DialogTitle>
            <DialogDescription id="bulk-edit-desc">
              Leave a field blank to keep its current value unchanged.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>New Value</Label>
              <Input
                type="number"
                placeholder="Leave blank to keep existing values"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Data Type</Label>
              <Select value={bulkType} onValueChange={(v) => setBulkType(v as "" | "actual" | "forecast")}>
                <SelectTrigger>
                  <SelectValue placeholder="Keep existing" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Keep existing</SelectItem>
                  <SelectItem value="actual">Actual</SelectItem>
                  <SelectItem value="forecast">Forecast</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input
                placeholder="Leave blank to keep existing notes"
                value={bulkNotes}
                onChange={(e) => setBulkNotes(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkEditOpen(false)}>Cancel</Button>
            <Button
              onClick={handleBulkSave}
              disabled={batchUpdateMutation.isPending || (bulkValue.trim() === "" && bulkType === "" && bulkNotes.trim() === "")}
            >
              {batchUpdateMutation.isPending ? "Saving…" : `Apply to ${selected.size} Record${selected.size !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Single Delete Confirm ────────────────────────────────────────── */}
      <AlertDialog open={deleteId !== null} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this record?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteId !== null && deleteMutation.mutate({ id: deleteId })}
              disabled={deleteMutation.isPending}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Bulk Delete Confirm ──────────────────────────────────────────── */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} record{selected.size !== 1 ? "s" : ""}?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => batchDeleteMutation.mutate({ ids: Array.from(selected) })}
              disabled={batchDeleteMutation.isPending}
            >
              {batchDeleteMutation.isPending ? "Deleting…" : "Delete All"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

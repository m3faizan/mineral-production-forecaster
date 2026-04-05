import { useState } from "react";
import { Link } from "wouter";
import { useListMinerals, useCreateMineral, useDeleteMineral, getListMineralsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Pickaxe, Plus, Trash2, Edit } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

export default function MineralsList() {
  const { data: minerals, isLoading } = useListMinerals();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newMineral, setNewMineral] = useState({ name: "", unit: "", category: "metallic", description: "" });
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const createMutation = useCreateMineral({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListMineralsQueryKey() });
        setIsAddOpen(false);
        setNewMineral({ name: "", unit: "", category: "metallic", description: "" });
        toast({ title: "Mineral added successfully" });
      },
      onError: () => {
        toast({ title: "Failed to add mineral", variant: "destructive" });
      }
    }
  });

  const deleteMutation = useDeleteMineral({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListMineralsQueryKey() });
        toast({ title: "Mineral deleted" });
      }
    }
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({ data: newMineral });
  };

  return (
    <div className="p-8 space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Minerals Management</h1>
          <p className="text-muted-foreground mt-2">Manage the list of tracked minerals and their properties.</p>
        </div>
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Add Mineral
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add New Mineral</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" value={newMineral.name} onChange={e => setNewMineral({...newMineral, name: e.target.value})} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="unit">Unit (e.g. tonnes, barrels)</Label>
                <Input id="unit" value={newMineral.unit} onChange={e => setNewMineral({...newMineral, unit: e.target.value})} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Category</Label>
                <Select value={newMineral.category} onValueChange={v => setNewMineral({...newMineral, category: v})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="metallic">Metallic</SelectItem>
                    <SelectItem value="non-metallic">Non-Metallic</SelectItem>
                    <SelectItem value="fuel">Fuel</SelectItem>
                    <SelectItem value="gemstone">Gemstone</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description (Optional)</Label>
                <Input id="description" value={newMineral.description} onChange={e => setNewMineral({...newMineral, description: e.target.value})} />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Adding..." : "Add Mineral"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-4 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : minerals && minerals.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {minerals.map((mineral) => (
                  <TableRow key={mineral.id}>
                    <TableCell className="font-mono text-muted-foreground">{mineral.id}</TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/minerals/${mineral.id}`} className="text-primary hover:underline flex items-center">
                        <Pickaxe className="h-3 w-3 mr-2 text-muted-foreground" />
                        {mineral.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{mineral.category}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{mineral.unit}</TableCell>
                    <TableCell className="text-muted-foreground max-w-xs truncate" title={mineral.description || ""}>
                      {mineral.description || "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="ghost" 
                        size="icon"
                        onClick={() => {
                          if (confirm(`Are you sure you want to delete ${mineral.name}?`)) {
                            deleteMutation.mutate({ id: mineral.id });
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No minerals found. Add one to get started.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

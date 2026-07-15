import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { actions, flushCloudSync } from "@/lib/tabnest-store";

export function AddCollectionDialog({ triggerLabel = "New collection" }: { triggerLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [space, setSpace] = useState("Personal");
  const [tags, setTags] = useState("");
  const [description, setDescription] = useState("");

  const submit = () => {
    if (!name.trim()) return;
    actions.addCollection(
      name.trim(),
      space,
      description.trim(),
      tags.split(",").map((t) => t.trim()).filter(Boolean),
    );
    void flushCloudSync();
    toast.success("Collection created");
    setOpen(false);
    setName("");
    setTags("");
    setDescription("");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5" data-newcollection-button>
          <Plus className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New collection</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Input placeholder="Collection name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <Input placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Input placeholder="Tags, comma separated" value={tags} onChange={(e) => setTags(e.target.value)} />
          <Select value={space} onValueChange={setSpace}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["Personal", "Work", "Research", "Design"].map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit}>Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import type { ReactNode } from "react";
import { PrintButton } from "@/components/print";
import { currentUser } from "@/lib/session";
export const dynamic = "force-dynamic";
export default async function PrintLayout({ children }: { children: ReactNode }) { await currentUser(); return <div className="print"><PrintButton />{children}</div>; }

import { bars } from "@/lib/barcode";
export function Barcode({ text }: { text: string }) { const { path, width } = bars(text); return <svg className="barcode" viewBox={`0 0 ${width} 1`} preserveAspectRatio="none" role="img" aria-label={text} shapeRendering="crispEdges"><path d={path} /></svg>; }

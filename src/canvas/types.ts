export type Side = 'top' | 'right' | 'bottom' | 'left';

export type End = 'none' | 'arrow';

export type NodeType = 'text' | 'file' | 'link' | 'group';

export interface CanvasNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  sides?: number;
  text?: string;
  file?: string;
  url?: string;
  label?: string;
  [extra: string]: unknown;
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: Side;
  toSide?: Side;
  fromEnd?: End;
  toEnd?: End;
  label?: string;
  color?: string;
  [extra: string]: unknown;
}

export interface Canvas {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  [extra: string]: unknown;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

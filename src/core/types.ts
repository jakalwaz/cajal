export interface Note { path: string; title: string; size: number; mtime: number }

/** Notes plus directed links between them, as indices into `notes`. */
export interface VaultGraph { notes: Note[]; links: [number, number][] }

export type CellKind = 'pyramidal' | 'stellate' | 'bipolar' | 'purkinje' | 'granule';

export interface Cell {
	path: string;
	title: string;
	region: number;
	kind: CellKind;
	x: number;
	y: number;
	/** Reach of the dendrites, in plate units. */
	reach: number;
	/** Soma radius as a fraction of reach. */
	soma: number;
	/** Direction of the apical dendrite, in radians. */
	angle: number;
	inbound: number;
	outbound: number;
	/** 1 is fresh ink, 0 is bare pencil. */
	strength: number;
}

export interface Fibre {
	from: number;
	to: number;
	/** Flat [x, y, ...] polyline running from soma to synapse. */
	line: Float32Array;
	/** 0 for a link never walked, towards 1 for a well-worn one. */
	strength: number;
}

export interface Region { name: string; count: number; anchor: [number, number]; centre: [number, number] }

export interface Scene {
	kind: 'brain' | 'local';
	cells: Cell[];
	fibres: Fibre[];
	regions: Region[];
	/** Fibre indices touching each cell. */
	wiring: number[][];
	caption: string;
	detail: string;
}

export interface Camera { k: number; x: number; y: number }

export const PLATE = { width: 1000, height: 860 } as const;

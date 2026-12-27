export interface Palette {
	dark: boolean;
	paper: string;
	stain: string;
	ink: string;
	/** Diluted ink, for the engraving and untravelled fibres. */
	wash: string;
	graphite: string;
	/** Carmine histology stain; used for signals and nothing else. */
	carmine: string;
}

export const PAPER: Palette = {
	dark: false, paper: '#e2d3b0', stain: '#a98a55', ink: '#1c1511', wash: '#543a26', graphite: '#7c786f', carmine: '#9a2433',
};

const channels = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** An opaque tint, for marks that overlap and must not darken where they do. */
export const tint = (paper: string, ink: string, amount: number): string => {
	const a = channels(paper), b = channels(ink);
	return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * amount)).join(' ')})`;
};

/** The same drawing as a glass-plate negative. */
export const NEGATIVE: Palette = {
	dark: true, paper: '#1a1d1c', stain: '#4a4a3e', ink: '#ece6d3', wash: '#9c9581', graphite: '#6d716c', carmine: '#dc8a90',
};

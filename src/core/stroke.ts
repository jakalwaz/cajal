/** Appends a tapering pen stroke to `path` as one filled outline. Points are flat [x, y, halfWidth, ...]. */
export function addStroke(path: Path2D, p: number[]): void {
	const n = p.length / 3;
	if (n < 2) return;
	const left: number[] = [], right: number[] = [];
	for (let i = 0; i < n; i++) {
		const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], d = Math.hypot(dx, dy) || 1, w = p[i * 3 + 2];
		left.push(p[i * 3] - (dy / d) * w, p[i * 3 + 1] + (dx / d) * w);
		right.push(p[i * 3] + (dy / d) * w, p[i * 3 + 1] - (dx / d) * w);
	}
	path.moveTo(left[0], left[1]);
	for (let i = 1; i < n; i++) path.lineTo(left[i * 2], left[i * 2 + 1]);
	for (let i = n - 1; i >= 0; i--) path.lineTo(right[i * 2], right[i * 2 + 1]);
	path.closePath();
}

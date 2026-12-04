export type Cell = number[] | string; // [distance, low, high, ax, ay, bx, by] or a withheld category
export type Profile = {
  status: string;
  category: string;
  message: string;
  fit_rms_mm: number | null;
  check_rms_mm: number | null;
  fit_ids: number[];
  check_ids: number[];
  annotated?: string;
};
export type Corner = { id: number; px: number; py: number; x_mm: number; y_mm: number };
export type Marker = { id: number; corners_px: [number, number][] };
export type Photo = {
  index: number;
  file: string;
  width: number;
  height: number;
  charuco: Corner[];
  markers: Marker[];
  pose?: { camera_mm: number[]; R: number[] };
  seed_pair: [number, number];
  pairs: [number, number, number, Record<string, Cell>][];
  strict: Profile;
  bench: Profile;
};
export type Summary = {
  pairs: number;
  measured: number;
  covered: number;
  mae_mm: number;
  rmse_mm: number;
  max_abs_mm: number;
  coverage: number;
  median_width_mm: number;
};
export type RealBench = {
  engine_version: string;
  opencv: string;
  tolerances: { marker_corner_px: number; scale_mm: number; endpoint_click_px: number };
  intrinsics: { fx: number; fy: number; cx: number; cy: number };
  board: {
    id: string;
    width_mm: number;
    height_mm: number;
    square_mm: number;
    marker_mm: number;
    markers: { id: number; x_mm: number; y_mm: number }[];
  };
  photos: Photo[];
  summary: Record<'strict' | 'bench', Summary>;
  unattested: { category: string; message: string };
};
export type GalleryCase = {
  name: string;
  status: string;
  category: string | null;
  message: string;
  distance_mm: number | null;
  interval_mm: { low: number; high: number } | null;
  image: string | null;
};
export type Gallery = { synthetic: boolean; cases: GalleryCase[] };

export type ProfileName = 'bench' | 'strict';

export const REASONS: Record<string, string> = {
  calibration_residual:
    'Marker residuals exceed the calibration gate, so the plane fit is not trusted and no dimension is reported.',
  point_outside_valid_region:
    'A clicked point lies outside the convex hull of the markers used for the fit, so it is not reported.',
  markers_insufficient: 'Fewer markers were found than the fit and its hold-out check need.',
  markers_ill_spread: 'The markers are nearly collinear or too clustered to fix the plane.',
  coplanarity_not_attested: 'The operator did not attest that both points lie on the board plane.',
};

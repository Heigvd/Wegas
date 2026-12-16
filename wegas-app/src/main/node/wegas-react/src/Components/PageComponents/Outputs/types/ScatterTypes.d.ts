/**
 * Types of the Scatter plot component.
 * Global (no import/export): also loaded in the script editor,
 * so the "Series" script can be typed as ScatterSerie[].
 */

interface ScatterPoint {
  x: number;
  y: number;
}

/** 'none': no area, 'solid': plain color, 'gradient': color fading to transparent */
type ScatterAreaFill = 'none' | 'solid' | 'gradient';

/** Appearance of a serie */
interface ScatterSerieStyle {
  /** Main color of the serie (line, points and area) */
  color?: string;
  /** Fill the area between the line and y=0 (default 'none') */
  areaFill?: ScatterAreaFill;
  /** Opacity of the area fill (top of the gradient), default 0.6 */
  fillOpacity?: number;
  /** true: smooth monotone curve; number: bezier tension (0 = straight lines) */
  smooth?: boolean | number;
  /** Show the points (default true) */
  showPoints?: boolean;
  /** Width of the line, in pixels */
  lineWidth?: number;
}

interface ScatterSerie {
  /** Name of the serie, displayed in the legend and the tooltip */
  label: string;
  points: ScatterPoint[];
  /** Appearance of the serie */
  style?: ScatterSerieStyle;
  /** Legacy: background color of the points. Prefer style.color. */
  fill?: string;
  allowDrag?: boolean;
}

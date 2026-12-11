import {
  Chart as ChartJS,
  ChartEvent,
  Filler,
  Legend,
  LegendElement,
  LegendItem,
  LinearScale,
  LineElement,
  Plugin,
  PointElement,
  ScriptableContext,
  Tooltip,
  TooltipItem,
} from 'chart.js';
import 'chartjs-plugin-dragdata';
import ZoomPlugin from 'chartjs-plugin-zoom';
import * as Color from 'color';
import { merge } from 'lodash-es';
import * as React from 'react';
import { Scatter } from 'react-chartjs-2';
import { IScript } from 'wegas-ts-api';
import { flex, halfOpacity } from '../../../css/classes';
import { entityIs } from '../../../data/entities';
import { classOrNothing } from '../../../Helper/className';
//////////////////////////////////////////////////////
// The CreatePoint Plugin
//////////////////////////////////////////////////////
import { wlog } from '../../../Helper/wegaslog';
import { useDeepMemo } from '../../Hooks/useDeepMemo';
import {
  ScriptCallback,
  useScript,
  useScriptCallback,
} from '../../Hooks/useScript';
import { CheckBox } from '../../Inputs/Boolean/CheckBox';
import { IconButton } from '../../Inputs/Buttons/IconButton';
import {
  pageComponentFactory,
  registerComponent,
} from '../tools/componentFactory';
import { WegasComponentProps } from '../tools/EditableComponent';
import { classStyleIdSchema } from '../tools/options';
import { schemaProps } from '../tools/schemaProps';

interface DoubleClickOptions {
  onDoubleClick?: ValueCb;
}

let clickTime: number | undefined = undefined;

const ChartJSDoubleClickPlugin: Plugin<'scatter'> = {
  id: 'doubleClick',
  //  afterInit: function (chartInstance, _args, options: DoubleClickOptions) {
  //    const plugins = chartInstance.config.options?.plugins as {
  //      doubleClick?: CreateDoubleClickOptions;
  //    };
  //    if (plugins?.doubleClick) {
  //      const pluginOptions = plugins?.createPoint as DoubleClickOptions;
  //      const canvas = chartInstance.canvas as Node;
  //    }
  //  },
  beforeEvent: function (chart, args, anyOptions) {
    const options = anyOptions as unknown as DoubleClickOptions;
    if (options.onDoubleClick) {
      if (args.event.type === 'click') {
        const currentTime = new Date().getTime();
        if (clickTime) {
          const delta = currentTime - clickTime;
          wlog('Delta: ', delta);
          if (delta < 350) {
            // double-click detected
            const x = chart.scales.x.getValueForPixel(args.event.x!);
            const y = chart.scales.y.getValueForPixel(args.event.y!);

            wlog('Double click', x, y);
            if (x != undefined && y != undefined) {
              options.onDoubleClick({ x, y });
            }
            clickTime = undefined;
          } else {
            wlog('Too late');
            clickTime = currentTime;
          }
        } else {
          wlog('First late');
          clickTime = currentTime;
        }
      }
    }
  },
};

ChartJS.register(ChartJSDoubleClickPlugin);

//////////////////////////////////////////////////////

//////////////////////////////////////////////////////
// Gradient area fills
//////////////////////////////////////////////////////

/** Default opacity at the top of an area fill */
const DEFAULT_FILL_OPACITY = 0.6;
/** Opacity at the bottom of a legend box, relative to its top */
const LEGEND_GRADIENT_BOTTOM_RATIO = 0.2;

function withOpacity(color: string, opacity: number): string {
  try {
    const c = Color(color);
    return c.alpha(c.alpha() * opacity).string();
  } catch {
    return color;
  }
}

function verticalGradient(
  ctx: CanvasRenderingContext2D,
  top: number,
  bottom: number,
  color: string,
  topOpacity: number,
  bottomOpacity: number,
): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, withOpacity(color, topOpacity));
  gradient.addColorStop(1, withOpacity(color, bottomOpacity));
  return gradient;
}

/**
 * Scriptable backgroundColor fading from color (top of chart area) to transparent (bottom)
 */
function areaGradient(color: string, opacity: number) {
  return (context: ScriptableContext<'line'>) => {
    const { chart } = context;
    const area = chart.chartArea;
    if (!area) {
      // initial layout not done yet
      return withOpacity(color, opacity);
    }
    return verticalGradient(
      chart.ctx,
      area.top,
      area.bottom,
      color,
      opacity,
      0,
    );
  };
}

/** chart.legend typings omit the (public) hit boxes */
interface LegendWithHitBoxes {
  legendItems?: LegendItem[];
  legendHitBoxes?: { top: number; height: number }[];
}

interface LegendGradientOptions {
  /** gradient definition by dataset index */
  series?: Record<number, { color: string; opacity: number }>;
}

/**
 * The legend boxes are drawn outside the chart area, so the area gradient would be
 * (almost) transparent there. This plugin gives each box its own gradient.
 */
const ChartJSLegendGradientPlugin: Plugin<'scatter'> = {
  id: 'legendGradient',
  beforeDraw: function (chart, _args, anyOptions) {
    const options = anyOptions as unknown as LegendGradientOptions;
    const legend = chart.legend as LegendWithHitBoxes | undefined;
    if (!options?.series || !legend?.legendItems || !legend.legendHitBoxes) {
      return;
    }
    legend.legendItems.forEach((item, i) => {
      const box = legend.legendHitBoxes![i];
      const gradient =
        item.datasetIndex != null ? options.series![item.datasetIndex] : null;
      if (box && gradient) {
        item.fillStyle = verticalGradient(
          chart.ctx,
          box.top,
          box.top + box.height,
          gradient.color,
          gradient.opacity,
          gradient.opacity * LEGEND_GRADIENT_BOTTOM_RATIO,
        );
      }
    });
  },
};

ChartJS.register(ChartJSLegendGradientPlugin);

//////////////////////////////////////////////////////

ChartJS.register(
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Legend,
  Tooltip,
);
ChartJS.register(ZoomPlugin);

// ScatterSerie, ScatterSerieStyle, ScatterPoint and ScatterAreaFill: see types/ScatterTypes.d.ts

type ChartStyle = 'default' | 'modern';

const MODERN_TICK_COLOR = '#BFBFBF';
const MODERN_GRID_COLOR = '#BFBFBF';

const MODERN_SCALES = {
  x: {
    grid: { display: false },
    border: { display: false },
    ticks: { color: MODERN_TICK_COLOR },
  },
  y: {
    grid: { color: MODERN_GRID_COLOR },
    border: { display: false },
    ticks: { color: MODERN_TICK_COLOR },
  },
};

/** Line width of a serie highlighted from the legend */
const HIGHLIGHT_LINE_WIDTH = 8;
/** Point radius of a highlighted serie without line */
const HIGHLIGHT_POINT_RADIUS = 6;

/**
 * Keep legend items in series order: the legend sorts by dataset "order",
 * which is changed to draw the highlighted serie on top.
 */
function sortLegendBySerie(a: LegendItem, b: LegendItem): number {
  return (a.datasetIndex ?? 0) - (b.datasetIndex ?? 0);
}

/** Default legend items, without border around the boxes */
function legendLabelsWithoutBorder(chart: ChartJS): LegendItem[] {
  return ChartJS.defaults.plugins.legend.labels
    .generateLabels(chart)
    .map(item => ({ ...item, lineWidth: 0 }));
}

const MODERN_LEGEND_LABELS = {
  useBorderRadius: true,
  borderRadius: 2,
  boxWidth: 16,
  boxHeight: 16,
  padding: 16,
};

const TOOLTIP_BACKGROUND = '#555555';

const TOOLTIP_FALLBACK_COLOR = '#ffffff';

/** Solid color of a serie, for the tooltip color box (area may be a gradient) */
function serieSolidColor(item: TooltipItem<'scatter'>): string {
  const { pointBackgroundColor, backgroundColor, borderColor } = item.dataset;
  for (const color of [pointBackgroundColor, backgroundColor, borderColor]) {
    if (typeof color === 'string') {
      return color;
    }
  }
  return TOOLTIP_FALLBACK_COLOR;
}

function formatValue(
  item: TooltipItem<'scatter'>,
  axis: 'x' | 'y',
): string {
  const value = item.parsed[axis];
  if (value == null) {
    return '';
  }
  return item.chart.scales[axis]?.getLabelForValue(value) ?? String(value);
}

/**
 * Tooltip label of a serie: "name: y", or "name: (x ; y)" when the x value is shown.
 * ";" separator: values are locale formatted, so "," may be a decimal separator
 */
function tooltipLabel(showX: boolean) {
  return (item: TooltipItem<'scatter'>): string => {
    const y = formatValue(item, 'y');
    const value = showX ? `(${formatValue(item, 'x')} ; ${y})` : y;
    return `${item.dataset.label ?? ''}: ${value}`;
  };
}

/**
 * Tooltip: one line per hovered serie (several when points overlap),
 * with the serie color box, then "name: value"
 */
const TOOLTIP = {
  backgroundColor: TOOLTIP_BACKGROUND,
  bodyColor: '#ffffff',
  bodyFont: { size: 12, weight: 'bold' as const },
  bodyAlign: 'left' as const,
  padding: { x: 12, y: 6 },
  cornerRadius: 5,
  caretSize: 0,
  displayColors: true,
  // Chart.js draws the color 1px inside a box filled with multiKeyBackground (white
  // by default), with gaps in rounded corners. Make that box transparent and cover
  // the gaps with a 3px border of the serie color (see labelColor).
  // Half of the border is outside: 9px box + 1.5px on each side = 12px visible.
  multiKeyBackground: 'transparent',
  boxWidth: 9,
  boxHeight: 9,
  boxPadding: 5.5,
  callbacks: {
    title: () => '',
    label: tooltipLabel(false),
    labelColor: (item: TooltipItem<'scatter'>) => {
      const color = serieSolidColor(item);
      return {
        borderColor: color,
        backgroundColor: color,
        borderWidth: 3,
        // + 1.5px of border outside = 2px visible radius
        borderRadius: 0.5,
      };
    },
  },
};

type ChartProps = React.ComponentProps<typeof Scatter>;

type LegendCb = (
  e: ChartEvent,
  item: LegendItem,
  legend: LegendElement<'scatter'>,
) => void;

type ChartDatasetBackground =
  | string
  | undefined
  | ((context: ScriptableContext<'line'>) => string | CanvasGradient);

type DragCb = (
  e: MouseEvent,
  datasetIndex: number,
  index: number,
  value: { x: number; y: number },
) => boolean;
type ValueCb = (value: { x: number; y: number }) => void;

type ChartOptionsWithPlugins = ChartProps['options'] & {
  plugins?: {
    doubleClick?: DoubleClickOptions;
    legendGradient?: LegendGradientOptions;
    dragData?: {
      /**
       * rounds the values to n decimal places
       * in this case 1, e.g 0.1234 => 0.1)
       */
      round?: number;
      /**
       * also enable dragging along the x-axis.
       * this solely works for continous, numerical x-axis scales (no categories or dates)!
       */
      dragX?: boolean;
      /**
       * how the tooltip while dragging [default = true]
       */
      showTooltip?: boolean;
      onDragStart?: DragCb;
      onDrag?: DragCb;
      onDragEnd?: DragCb;
    };
  };
};

type Scales = ChartOptionsWithPlugins['scales'];

function useScales(
  scales: undefined | Scales | IScript,
  context?: Record<string, unknown>,
): undefined | Scales {
  const evaluated = useScript<Scales>(
    entityIs(scales, 'Script') ? scales : undefined,
    context,
  );
  if (evaluated != null) {
    return evaluated;
  } else if (typeof scales === 'object') {
    return scales as Scales;
  } else {
    return undefined;
  }
}

export interface PlayerScatterChartProps extends WegasComponentProps {
  height?: number;
  series: IScript;
  legendPosition: 'top' | 'right' | 'bottom' | 'left';
  legendAlign: 'start' | 'center' | 'end';
  showLine: boolean;
  chartStyle?: ChartStyle;
  highlightFromLegend?: boolean;
  tooltipShowX?: boolean;
  allowZoom: boolean;
  responsive: boolean;
  allowDoubleClick: boolean;
  onDblClickCallback?: ScriptCallback;
  allowDrag?: boolean;
  onDragCallback: ScriptCallback;
  onDragStartCallback: ScriptCallback;
  onDragEndCallback: ScriptCallback;
  scales?: Scales | IScript;
}

function PlayerScatterChart({
  height,
  showLine,
  chartStyle,
  highlightFromLegend,
  tooltipShowX,
  allowZoom,
  responsive,
  series,
  legendPosition,
  legendAlign,
  allowDoubleClick,
  onDblClickCallback,
  allowDrag,
  onDragCallback,
  onDragStartCallback,
  onDragEndCallback,
  scales: scriptableScales,
  className,
  style,
  id,
  options,
  context,
}: PlayerScatterChartProps): JSX.Element {
  const evaluatedData = useScript<ScatterSerie[]>(series, context);

  const contextRef = React.useRef(context);
  contextRef.current = context;

  const dblCb = useScriptCallback<ValueCb>(onDblClickCallback, contextRef);

  const dragStartCb = useScriptCallback<DragCb>(
    onDragStartCallback,
    contextRef,
  );
  const dragCb = useScriptCallback<DragCb>(onDragCallback, contextRef);
  const dragEndCb = useScriptCallback<DragCb>(onDragEndCallback, contextRef);

  const scales = useScales(scriptableScales, context);

  //  const eMinY = useScriptableNumber(minY, context);
  //  const eMaxY = useScriptableNumber(maxY, context);
  //  const eMinX = useScriptableNumber(minX, context);
  //  const eMaxX = useScriptableNumber(maxX, context);

  const modern = chartStyle === 'modern';

  // Serie highlighted from the legend: hovered one first, else the pinned (clicked) one
  const [hoveredSerie, setHoveredSerie] = React.useState<number>();
  const [pinnedSerie, setPinnedSerie] = React.useState<number>();
  const highlighted = highlightFromLegend
    ? hoveredSerie ?? pinnedSerie
    : undefined;

  const onLegendHover = React.useCallback<LegendCb>((_e, item, legend) => {
    legend.chart.canvas.style.cursor = 'pointer';
    setHoveredSerie(item.datasetIndex);
  }, []);
  const onLegendLeave = React.useCallback<LegendCb>((_e, _item, legend) => {
    legend.chart.canvas.style.cursor = '';
    setHoveredSerie(undefined);
  }, []);
  const onLegendClick = React.useCallback<LegendCb>((_e, item) => {
    setPinnedSerie(pinned =>
      pinned === item.datasetIndex ? undefined : item.datasetIndex,
    );
  }, []);
  const legendGradients: LegendGradientOptions['series'] = {};

  const chartData: ChartProps['data'] = {
    datasets: (evaluatedData || [])
      .filter(serie => !!serie)
      .map((serie, index) => {
        const serieStyle = serie.style ?? {};
        const baseColor = serieStyle.color ?? serie.fill;
        const areaFill: ScatterAreaFill = baseColor
          ? serieStyle.areaFill ?? 'none'
          : 'none';
        const filled = areaFill !== 'none';
        const opacity = serieStyle.fillOpacity ?? DEFAULT_FILL_OPACITY;

        let backgroundColor: ChartDatasetBackground =
          serie.fill ?? serieStyle.color;
        if (areaFill === 'gradient') {
          backgroundColor = areaGradient(baseColor!, opacity);
          legendGradients[index] = { color: baseColor!, opacity };
        } else if (areaFill === 'solid') {
          backgroundColor = withOpacity(baseColor!, opacity);
        }

        const hidePoints = serieStyle.showPoints === false;
        // an area needs the line element, whatever the global showLine is
        const hasLine = filled || showLine;
        const isHighlighted = highlighted === index;

        return {
          label: serie.label,
          data: serie.points,
          backgroundColor,
          borderColor: isHighlighted ? baseColor : serieStyle.color,
          borderWidth:
            isHighlighted && hasLine
              ? HIGHLIGHT_LINE_WIDTH
              : serieStyle.lineWidth,
          borderCapStyle: isHighlighted ? 'round' : undefined,
          borderJoinStyle: isHighlighted ? 'round' : undefined,
          // lower order is drawn on top
          order: isHighlighted ? -1 : 0,
          pointBackgroundColor: filled || isHighlighted ? baseColor : undefined,
          pointBorderColor: isHighlighted ? baseColor : serieStyle.color,
          pointRadius:
            isHighlighted && !hasLine
              ? HIGHLIGHT_POINT_RADIUS
              : hidePoints
              ? 0
              : undefined,
          showLine: filled ? true : undefined,
          fill: filled ? 'origin' : false,
          tension:
            typeof serieStyle.smooth === 'number'
              ? serieStyle.smooth
              : undefined,
          cubicInterpolationMode:
            serieStyle.smooth === true ? 'monotone' : undefined,
          pointHitRadius: allowDrag ? 5 : undefined,
          dragData: allowDrag,
        };
      }),
  };

  const chartOptions: ChartOptionsWithPlugins = {
    responsive: responsive,
    showLine: showLine,
    animation: false,
    plugins: {
      legend: {
        position: legendPosition,
        align: legendAlign,
        labels: {
          ...(modern ? MODERN_LEGEND_LABELS : {}),
          sort: sortLegendBySerie,
          ...(modern || highlightFromLegend
            ? { generateLabels: legendLabelsWithoutBorder }
            : {}),
        },
        ...(highlightFromLegend
          ? {
              onHover: onLegendHover,
              onLeave: onLegendLeave,
              // replaces the default show/hide toggle
              onClick: onLegendClick,
            }
          : {}),
      },
      legendGradient: { series: legendGradients },
      tooltip: tooltipShowX
        ? merge({}, TOOLTIP, { callbacks: { label: tooltipLabel(true) } })
        : TOOLTIP,
    },
    // user scales take precedence over the style preset
    scales: modern ? merge({}, MODERN_SCALES, scales) : scales,
  };

  const chartRef = React.useRef<ChartJS<'scatter'>>(null);
  const [zoomEnabled, setZoomEnabled] = React.useState(false);

  const toggleZoomCb = React.useCallback(() => {
    setZoomEnabled(s => !s);
  }, [setZoomEnabled]);

  const resetZoomCb = React.useCallback(() => {
    if (chartRef.current) {
      chartRef.current.resetZoom();
    }
  }, []);

  if (allowZoom) {
    chartOptions.plugins!.zoom = {
      zoom: {
        wheel: {
          enabled: zoomEnabled,
        },
      },
      pan: {
        enabled: true,
      },
    };
  }

  if (allowDrag) {
    chartOptions.plugins!.dragData = {
      dragX: true,
      onDragStart: dragStartCb,
      onDrag: dragCb,
      onDragEnd: dragEndCb,
    };
  }

  if (allowDoubleClick && dblCb) {
    chartOptions.plugins!.doubleClick = {
      onDoubleClick: dblCb,
    };
  }

  const memoChartOptions = useDeepMemo(chartOptions);

  return (
    <div
      id={id}
      className={
        className +
        classOrNothing(halfOpacity, options.disabled || options.locked)
      }
      style={style}
    >
      <Scatter
        ref={chartRef}
        data={chartData}
        options={memoChartOptions}
        height={height}
      />
      <div className={flex}>
        {allowZoom ? (
          <>
            <IconButton
              icon="undo"
              tooltip="reset zoom"
              onClick={resetZoomCb}
            />
            <CheckBox
              value={zoomEnabled}
              onChange={toggleZoomCb}
              label="enable zoom"
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

registerComponent(
  pageComponentFactory({
    component: PlayerScatterChart,
    componentType: 'Output',
    id: 'Scatter',
    name: 'Scatter plot',
    icon: 'chart-line',
    illustration: 'scatter',
    schema: {
      series: {
        view: {
          type: 'customscript',
          language: 'TypeScript',
          label: 'Series',
          // see types/ScatterTypes.d.ts, also loaded in the script editor
          returnType: ['ScatterSerie[]'],
        },
      },
      legendPosition: schemaProps.select({
        label: 'Legend Position',
        value: 'top',
        values: ['top', 'right', 'bottom', 'left'],
        required: false,
      }),
      legendAlign: schemaProps.select({
        label: 'Legend Alignment',
        value: 'center',
        values: ['start', 'center', 'end'],
        required: false,
      }),
      allowDoubleClick: {
        type: 'boolean',
        value: false,
        view: {
          label: 'Allow Double-Click',
          description: 'allow double-clicks',
        },
      },
      onDblClickCallback: {
        type: 'object',
        value: {
          '@class': 'ScriptCallback',
          args: [],
          content: '',
        },
        view: {
          label: 'onDblClick callback',
          type: 'callback',
          callbackProps: {
            args: [['value', ['{ x: number; y: number }']]],
          },
        },
        visible: (_value, formValue) => {
          return formValue?.componentProperties?.allowDoubleClick;
        },
      },
      allowDrag: {
        type: 'boolean',
        value: false,
        view: {
          label: 'Allow Drag',
        },
      },
      onDragCallback: {
        type: 'object',
        value: {
          '@class': 'ScriptCallback',
          args: [],
          content: '',
        },
        view: {
          label: 'onDrag callback',
          type: 'callback',
          callbackProps: {
            args: [
              ['e', ['MouseEvent']],
              ['datasetIndex', ['number']],
              ['index', ['number']],
              ['value', ['{ x: number; y: number }']],
            ],
            returnType: ['boolean'],
          },
        },
        visible: (_value, formValue) => {
          return formValue?.componentProperties?.allowDrag;
        },
      },
      onDragStartCallback: {
        type: 'object',
        value: {
          '@class': 'ScriptCallback',
          args: [],
          content: ';',
        },
        view: {
          label: 'onDragStart callback',
          type: 'callback',
          callbackProps: {
            args: [
              ['e', ['MouseEvent']],
              ['datasetIndex', ['number']],
              ['index', ['number']],
              ['value', ['{ x: number; y: number }']],
            ],
            returnType: ['boolean'],
          },
        },
        visible: (_value, formValue) => {
          return formValue?.componentProperties?.allowDrag;
        },
      },
      onDragEndCallback: {
        type: 'object',
        value: {
          '@class': 'ScriptCallback',
          args: [],
          content: ';',
        },
        view: {
          label: 'onDragStart callback',
          type: 'callback',
          callbackProps: {
            args: [
              ['e', ['MouseEvent']],
              ['datasetIndex', ['number']],
              ['index', ['number']],
              ['value', ['{ x: number; y: number }']],
            ],
            returnType: ['boolean'],
          },
        },
        visible: (_value, formValue) => {
          return formValue?.componentProperties?.allowDrag;
        },
      },
      height: schemaProps.number({
        label: 'Height',
        required: false,
        value: undefined,
      }),
      showLine: schemaProps.boolean({
        label: 'Show lines',
        value: false,
      }),
      highlightFromLegend: schemaProps.boolean({
        label: 'Highlight serie from legend',
        value: false,
      }),
      tooltipShowX: schemaProps.boolean({
        label: 'Show X value in tooltip',
        value: false,
      }),
      chartStyle: schemaProps.select({
        label: 'Style',
        value: 'default',
        values: ['default', 'modern'],
        required: false,
      }),
      allowZoom: schemaProps.boolean({
        label: 'Allow zoom',
        value: false,
      }),
      responsive: schemaProps.boolean({
        label: 'Responsive',
        value: false,
      }),
      scales: {
        view: {
          type: 'scriptable',
          label: 'Scales',
          scriptProps: {
            language: 'TypeScript',
            returnType: ['unknown'],
          },
          literalSchema: {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                view: { label: 'X' },
                properties: {
                  min: schemaProps.number({
                    label: 'min',
                    layout: 'extraShortInline',
                  }),
                  max: schemaProps.number({
                    label: 'max',
                    layout: 'extraShortInline',
                  }),
                },
              },
              y: {
                type: 'object',
                view: { label: 'Y' },
                properties: {
                  min: schemaProps.number({
                    label: 'min',
                    layout: 'extraShortInline',
                  }),
                  max: schemaProps.number({
                    label: 'max',
                    layout: 'extraShortInline',
                  }),
                },
              },
            },
          },
        },
      },
      ...classStyleIdSchema,
    },
  }),
);

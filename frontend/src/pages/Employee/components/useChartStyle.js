import { useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";

/**
 * Recharts styling derived from the MUI theme (same look as the Dashboard):
 * secondary-text ticks, faint lavender gridlines, rounded paper tooltips.
 */
export function useChartStyle() {
  const theme = useTheme();
  const { palette, typography } = theme;

  return {
    palette,
    axis: {
      tickLine: false,
      axisLine: false,
      tick: { fill: palette.text.secondary, fontSize: 12, fontFamily: typography.fontFamily },
    },
    grid: {
      stroke: alpha(palette.secondary.main, 0.45),
      strokeDasharray: "3 3",
      vertical: false,
    },
    tooltip: {
      contentStyle: {
        background: palette.background.paper,
        border: `1px solid ${palette.secondary.main}`,
        borderRadius: 12,
        fontFamily: typography.fontFamily,
        fontSize: 13,
        color: palette.text.primary,
      },
      labelStyle: { color: palette.text.primary, fontWeight: 600 },
      itemStyle: { color: palette.text.primary },
      cursor: { fill: alpha(palette.primary.main, 0.06) },
    },
  };
}

import { Box, IconButton, TextField, Tooltip } from "@mui/material";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import { lineColor } from "./SharedUI.jsx";
import { monthLabel } from "../../../utils/money.js";
import { shiftMonthKey } from "../../../utils/finance.js";

const arrowSx = {
  border: 1,
  borderColor: lineColor,
  borderRadius: "10px",
  bgcolor: "background.default",
};

/**
 * Previous / next month arrows around a native month input.
 * `max` (YYYY-MM) disables moving past that month, e.g. the current month.
 */
export default function MonthPicker({ value, onChange, max }) {
  const next = shiftMonthKey(value, 1);
  const nextDisabled = Boolean(max) && next > max;

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
      <Tooltip title={`Previous month (${monthLabel(shiftMonthKey(value, -1))})`}>
        <IconButton
          size="small"
          aria-label="Previous month"
          onClick={() => onChange(shiftMonthKey(value, -1))}
          sx={arrowSx}
        >
          <ChevronLeftRounded fontSize="small" />
        </IconButton>
      </Tooltip>
      <TextField
        size="small"
        type="month"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (v && (!max || v <= max)) onChange(v);
        }}
        slotProps={{ htmlInput: { max, "aria-label": "Month" } }}
        sx={{ width: 200 }}
      />
      <Tooltip title={nextDisabled ? "No later data yet" : `Next month (${monthLabel(next)})`}>
        <span>
          <IconButton
            size="small"
            aria-label="Next month"
            disabled={nextDisabled}
            onClick={() => onChange(next)}
            sx={arrowSx}
          >
            <ChevronRightRounded fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
}

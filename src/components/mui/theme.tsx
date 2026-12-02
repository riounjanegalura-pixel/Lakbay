"use client";

import type { ReactNode } from "react";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
// Lets the theme style the date picker's parts (MuiPickersOutlinedInput) with type checking.
import type {} from "@mui/x-date-pickers/themeAugmentation";

/**
 * Material UI printed on Lakbay paper. MUI's color helpers need sRGB, so these are the hex
 * equivalents of the OKLCH tokens in globals.css (harbor, ink, lines, card, danger). Keep them
 * in step if a token changes. Fonts come from the same next/font variables as the rest of the app.
 */
export const lakbayTheme = createTheme({
  cssVariables: true,
  palette: {
    mode: "light",
    primary: { main: "#00445a", dark: "#003345", light: "#d9ebf3", contrastText: "#fefcf7" },
    error: { main: "#9e2d28" },
    text: { primary: "#122229", secondary: "#3a4a53", disabled: "#4f5d65" },
    divider: "#c2b9ad",
    background: { default: "#f9f5ed", paper: "#fefcf7" },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: "var(--font-figtree), ui-sans-serif, system-ui, sans-serif",
  },
  components: {
    // Date fields look like Lakbay's own inputs: card stock, 3:1 control border, 8px cut, 44px tall.
    MuiPickersOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: "#fefcf7",
          borderRadius: 8,
          minHeight: 44,
          fontSize: 16,
          "& .MuiPickersOutlinedInput-notchedOutline": { borderColor: "#8d8579" },
          "&.Mui-focused .MuiPickersOutlinedInput-notchedOutline": { borderColor: "#003345", borderWidth: 2 },
          "&.Mui-error .MuiPickersOutlinedInput-notchedOutline": { borderColor: "#9e2d28" },
        },
      },
    },
    MuiSlider: {
      styleOverrides: {
        root: { height: 6 },
        rail: { backgroundColor: "#c2b9ad", opacity: 1 },
        thumb: {
          width: 22,
          height: 22,
          backgroundColor: "#fefcf7",
          border: "2px solid #00445a",
          "&:focus-visible, &.Mui-focusVisible": { boxShadow: "0 0 0 4px #d9ebf3", outline: "2px solid #003345", outlineOffset: 2 },
        },
        valueLabel: {
          fontFamily: "var(--font-plex-mono), ui-monospace, monospace",
          fontVariantNumeric: "tabular-nums",
          backgroundColor: "#122229",
          borderRadius: 5,
        },
      },
    },
  },
});

/** Wraps the trips routes (app/(traveler)/trips/layout.tsx) so MUI styles are inserted before Tailwind's (enableCssLayer) and survive SSR. */
export function MuiProvider({ children }: { children: ReactNode }) {
  return (
    <AppRouterCacheProvider options={{ enableCssLayer: true }}>
      <ThemeProvider theme={lakbayTheme}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>{children}</LocalizationProvider>
      </ThemeProvider>
    </AppRouterCacheProvider>
  );
}

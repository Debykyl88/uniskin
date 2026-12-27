// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  Autocomplete,
  Button,
  Fab,
  Menu,
  MenuItem,
  Modal,
  SimpleTreeView,
  Snackbar,
  TextField,
  TreeItem,
} from "../src/index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("React regressions", () => {
  it("closes the native dialog before Modal leaves the page, so focus returns", () => {
    const connected: boolean[] = [];
    const close = vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) {
      connected.push(this.isConnected);
    });
    const { rerender } = render(<Modal open><button>Inside</button></Modal>);
    rerender(<Modal open={false}><button>Inside</button></Modal>);
    expect(connected).toEqual([true]);
    close.mockRestore();
  });

  it("auto-hides a Snackbar reopened after being hovered", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const view = (open: boolean) => <Snackbar open={open} message="Saved" autoHideDuration={1000} onClose={onClose} />;
    const { rerender } = render(view(true));
    fireEvent.mouseEnter(screen.getByText("Saved"));
    rerender(view(false));
    rerender(view(true));
    act(() => vi.advanceTimersByTime(1000));
    expect(onClose).toHaveBeenCalledWith(null, "timeout");
  });

  it("keeps Menu focus where the user put it when the parent re-renders", () => {
    function Example({ tick }: { tick: number }) {
      return (
        <Menu open onClose={() => {}} data-tick={tick}>
          <MenuItem>One</MenuItem>
          <MenuItem>Two</MenuItem>
        </Menu>
      );
    }
    const { rerender } = render(<Example tick={1} />);
    const second = screen.getByRole("menuitem", { name: "Two" });
    second.focus();
    rerender(<Example tick={2} />);
    expect(document.activeElement).toBe(second);
  });

  it("does not open a disabled tree branch", () => {
    render(
      <SimpleTreeView aria-label="Files">
        <TreeItem itemId="a" label="locked" disabled>
          <TreeItem itemId="b" label="child" />
        </TreeItem>
      </SimpleTreeView>,
    );
    const row = screen.getByText("locked");
    const branch = row.closest("details")!;
    row.focus();
    fireEvent.keyDown(row, { key: "ArrowRight" });
    expect(branch.open, "arrow key").toBe(false);
    expect(fireEvent.click(row), "click is cancelled").toBe(false);
  });

  it("describes the Autocomplete input with its helper text and error", () => {
    render(<Autocomplete options={["a"]} label="Site" renderInput={() => <TextField error helperText="Pick one" />} />);
    const input = screen.getByRole("combobox");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const id = input.getAttribute("aria-describedby")!;
    expect(document.getElementById(id)?.textContent).toBe("Pick one");
  });

  it("does not navigate from a loading link Button", () => {
    render(<Button href="/x" loading>Go</Button>);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps Button-only props off the Fab element and shows loading", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Fab loading variant="contained" aria-label="Add">+</Fab>);
    const fab = screen.getByRole("button", { name: "Add" });
    expect(fab.getAttribute("aria-busy")).toBe("true");
    expect(fab.hasAttribute("variant")).toBe(false);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

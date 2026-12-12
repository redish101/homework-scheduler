// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../src/App";
import { loadSession } from "../src/core/storage";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("homework scheduler app", () => {
  it("goes from an empty list to a running session and survives a reload", async () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "作业调度" })).toBeTruthy();

    expect(document.querySelectorAll("tbody tr").length).toBe(1);
    fireEvent.click(screen.getByText("载入示例"));
    await waitFor(() => {
      expect(document.querySelectorAll("tbody tr").length).toBe(8);
    });

    fireEvent.click(screen.getByText("生成最优计划"));
    await waitFor(() => {
      expect(screen.getByText(/已证明最优|近似最优/)).toBeTruthy();
    }, { timeout: 15000 });

    fireEvent.click(screen.getByText("开始执行"));
    await waitFor(() => {
      expect(screen.getByText("完成这项")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("完成这项"));
    await waitFor(() => {
      expect(screen.getByText("刚才专注吗？")).toBeTruthy();
    });
    fireEvent.click(screen.getByLabelText("专注度 5 分"));
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "完成回顾" })).toBeTruthy();
    });

    const saved = loadSession();
    expect(saved).toBeTruthy();
    expect(saved!.results.length).toBe(1);
    expect(saved!.results[0].focus).toBe(5);

    // Simulates the user closing the tab and coming back later.
    cleanup();
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "完成回顾" })).toBeTruthy();
    });
    const again = loadSession();
    expect(again!.results.length).toBe(1);
    expect(again!.phase).toBe("focus");
  }, 30000);

  it("refuses to plan an empty list", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("清空"));
    await waitFor(() => {
      expect(document.querySelectorAll("tbody tr").length).toBe(0);
    });
    fireEvent.click(screen.getByText("生成最优计划"));
    await waitFor(() => {
      expect(screen.getByText("先加至少一项作业。")).toBeTruthy();
    });
    expect(loadSession()).toBeNull();
  });
});

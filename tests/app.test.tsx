// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../src/App";
import { loadSession, saveSession } from "../src/core/storage";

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
      expect(screen.getByText("本项专注程度")).toBeTruthy();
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
      expect(screen.getByText("请至少添加一项作业。")).toBeTruthy();
    });
    expect(loadSession()).toBeNull();
  });
  it("lets the estimate field be cleared and retyped", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("载入示例"));
    await waitFor(() => {
      expect(document.querySelectorAll("tbody tr").length).toBe(8);
    });
    const inputs = screen.getAllByLabelText("预计分钟") as HTMLInputElement[];
    const first = inputs[0];
    expect(first.value).toBe("45");

    fireEvent.focus(first);
    fireEvent.change(first, { target: { value: "" } });
    expect(first.value).toBe("");
    fireEvent.change(first, { target: { value: "12" } });
    fireEvent.blur(first);
    await waitFor(() => {
      expect(first.value).toBe("12");
    });
    // 合计从 4 小时 10 分变成 3 小时 37 分。
    expect(screen.getByText(/合计 3 小时 37 分/)).toBeTruthy();
  }, 30000);

  it("keeps the timer climbing across the four-second persistence tick", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("载入示例"));
    await waitFor(() => {
      expect(document.querySelectorAll("tbody tr").length).toBe(8);
    });
    fireEvent.click(screen.getByText("生成最优计划"));
    await waitFor(() => {
      expect(screen.getByText("开始执行")).toBeTruthy();
    }, { timeout: 15000 });
    fireEvent.click(screen.getByText("开始执行"));
    await waitFor(() => {
      expect(document.querySelector(".timer")).toBeTruthy();
    });

    const readTimer = () => {
      const text = document.querySelector(".timer")?.textContent ?? "";
      const m = /(\d\d):(\d\d)/.exec(text);
      return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
    };
    // 修复前：每 4 秒的持久化会把显示计时归零，永远到不了 5 秒。
    await waitFor(() => {
      expect(readTimer()).toBeGreaterThanOrEqual(5);
    }, { timeout: 9000, interval: 200 });
  }, 30000);

  it("counts the time while the page was closed", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("载入示例"));
    await waitFor(() => {
      expect(document.querySelectorAll("tbody tr").length).toBe(8);
    });
    fireEvent.click(screen.getByText("生成最优计划"));
    await waitFor(() => {
      expect(screen.getByText("开始执行")).toBeTruthy();
    }, { timeout: 15000 });
    fireEvent.click(screen.getByText("开始执行"));
    await waitFor(() => {
      expect(screen.getByText("完成这项")).toBeTruthy();
    });

    const saved = loadSession()!;
    // Simulates a tab that stayed closed for ten minutes mid-task.
    saveSession({ ...saved, accumulated: 0, lastSeen: Date.now() - 10 * 60 * 1000 });
    cleanup();

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("完成这项")).toBeTruthy();
    });
    // The ten minutes away are credited to the task, so the timer resumes near 10:00.
    expect(screen.getByText(/^(09|10):\d\d$/)).toBeTruthy();
    expect(loadSession()!.phase).toBe("focus");
  }, 30000);
});

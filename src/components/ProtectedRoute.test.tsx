import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";

const authState: Record<string, unknown> = {};
vi.mock("@/context/AuthContext", () => ({ useAuth: () => authState }));

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route element={<ProtectedRoute allow={["student"]} />}>
          <Route path="/dashboard" element={<p>student app</p>} />
        </Route>
        <Route path="/pending-approval" element={<p>awaiting approval</p>} />
        <Route path="/admin/dashboard" element={<p>admin home</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("ProtectedRoute signup approval gate", () => {
  beforeEach(() => {
    Object.assign(authState, { session: { user: { id: "u1" } }, role: "student", roleReady: true, loading: false });
  });

  it("sends a pending student to /pending-approval", () => {
    authState.approvalStatus = "pending";
    renderAt();
    expect(screen.getByText("awaiting approval")).toBeInTheDocument();
  });

  it("sends a rejected student to /pending-approval", () => {
    authState.approvalStatus = "rejected";
    renderAt();
    expect(screen.getByText("awaiting approval")).toBeInTheDocument();
  });

  it("lets an approved student in", () => {
    authState.approvalStatus = "approved";
    renderAt();
    expect(screen.getByText("student app")).toBeInTheDocument();
  });

  it("does not lock students out when the status could not be loaded", () => {
    authState.approvalStatus = null;
    renderAt();
    expect(screen.getByText("student app")).toBeInTheDocument();
  });

  it("never gates staff on approval status", () => {
    Object.assign(authState, { role: "admin", approvalStatus: "pending" });
    renderAt();
    expect(screen.getByText("admin home")).toBeInTheDocument();
  });
});

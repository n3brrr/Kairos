import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { messages } from "../messages";
import { Avatar, ProjectBadge } from "./Avatar";
import { Id, PriorityChip, StatusChip } from "./chips";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { Meter } from "./Meter";

const STATUSES = [
  "proposed",
  "backlog",
  "ready",
  "in_progress",
  "in_review",
  "done",
  "cancelled",
] as const;

describe("chips", () => {
  it.each(STATUSES)("draws %s with its own shape and its name", (status) => {
    render(<StatusChip status={status} />);
    const chip = screen.getByRole("img", { name: messages.statuses[status] });
    expect(chip).toHaveClass("st", status);
    expect(chip).toHaveTextContent(messages.statuses[status]);
  });

  it("gives the seven statuses seven different classes", () => {
    const shapes = STATUSES.map((status) => {
      const { container, unmount } = render(<StatusChip status={status} />);
      const shape = container.firstElementChild?.className;
      unmount();
      return shape;
    });
    expect(new Set(shapes).size).toBe(7);
  });

  it("keeps the name when the word is left out", () => {
    render(<StatusChip status="done" label={false} />);
    const chip = screen.getByRole("img", { name: messages.statuses.done });
    expect(chip).toHaveClass("sd", "done");
    expect(chip).not.toHaveTextContent(messages.statuses.done);
  });

  it.each(["P0", "P1", "P2", "P3"] as const)("shows %s as text", (priority) => {
    render(<PriorityChip priority={priority} />);
    expect(screen.getByText(priority)).toHaveClass("tag");
  });

  it("colors only the urgent priorities", () => {
    render(
      <>
        <PriorityChip priority="P0" />
        <PriorityChip priority="P1" />
        <PriorityChip priority="P2" />
      </>,
    );
    expect(screen.getByText("P0")).toHaveClass("p0");
    expect(screen.getByText("P1")).toHaveClass("p1");
    expect(screen.getByText("P2")).not.toHaveClass("p0", "p1");
  });
});

describe("Id", () => {
  const LONG = "0123456789abcdef0123456789abcdef";

  it("cuts a long id, keeps it whole in the title and copies it on click", async () => {
    const user = userEvent.setup();
    render(<Id value={LONG} />);
    const id = screen.getByRole("button", { name: "01234567" });
    expect(id).toHaveAttribute("title", LONG);
    await user.click(id);
    expect(await navigator.clipboard.readText()).toBe(LONG);
  });

  it("stays quiet when the clipboard refuses", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    render(<Id value="BOOT-034" />);
    await user.click(screen.getByRole("button", { name: "BOOT-034" }));
    expect(write).toHaveBeenCalledWith("BOOT-034");
  });
});

describe("Avatar and badge", () => {
  it("shows an assignee's initials with the id as its name", () => {
    render(<Avatar id="backend" />);
    expect(screen.getByRole("img", { name: "backend" })).toHaveTextContent("BA");
  });

  it("shows a dash for nobody", () => {
    render(<Avatar id={null} />);
    expect(screen.getByText(messages.noValue)).toBeInTheDocument();
  });

  it("marks who is working with a class, and not by color", () => {
    render(<Avatar id="backend" working />);
    expect(screen.getByRole("img", { name: "backend" })).toHaveClass("working");
  });

  it("never gives two people different hues", () => {
    render(
      <>
        <Avatar id="backend" />
        <Avatar id="frontend" />
        <ProjectBadge project={{ id: "a", title: "alpha", area: "x", status: "active" }} />
        <ProjectBadge project={{ id: "b", title: "beta", area: "x", status: "active" }} />
      </>,
    );
    for (const el of document.querySelectorAll(".avatar, .project-badge")) {
      expect(el.getAttribute("style")).toBeNull();
    }
  });

  it("shows two letters of a very long id and keeps it whole in the name", () => {
    const id = "x".repeat(200);
    render(<Avatar id={id} />);
    expect(screen.getByRole("img", { name: id })).toHaveTextContent(/^XX$/);
  });

  it("badges a project with the first letter of its title", () => {
    render(
      <ProjectBadge
        project={{ id: "kairos", title: "japanese N4", area: "x", status: "active" }}
      />,
    );
    expect(screen.getByText("J")).toBeInTheDocument();
  });
});

describe("Meter", () => {
  it("keeps the progressbar role and its values", () => {
    render(<Meter done={1} total={4} label="criteria" />);
    const bar = screen.getByRole("progressbar", { name: "criteria" });
    expect(bar).toHaveAttribute("aria-valuenow", "1");
    expect(bar).toHaveAttribute("aria-valuemax", "4");
    expect(bar.querySelectorAll("i")).toHaveLength(4);
    expect(bar.querySelectorAll("i.on")).toHaveLength(1);
  });

  it("shows an empty meter for 0 of 0, without NaN", () => {
    render(<Meter done={0} total={0} label="criteria" />);
    const bar = screen.getByRole("progressbar", { name: "criteria" });
    expect(bar.querySelectorAll("i")).toHaveLength(0);
    expect(bar.outerHTML).not.toContain("NaN");
  });

  it("never lights more dots than there are", () => {
    render(<Meter done={9} total={3} label="criteria" />);
    expect(screen.getByRole("progressbar").querySelectorAll("i.on")).toHaveLength(3);
  });
});

function Opener({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && (
        <Dialog
          title="New task"
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <input aria-label="title" />
          <button type="button">save</button>
        </Dialog>
      )}
    </>
  );
}

describe("Dialog", () => {
  it("is a modal dialog named by its title, with the focus inside", async () => {
    const user = userEvent.setup();
    render(<Opener />);
    await user.click(screen.getByRole("button", { name: "open" }));
    expect(screen.getByRole("dialog", { name: "New task" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("textbox", { name: "title" })).toHaveFocus();
  });

  it("keeps Tab inside, both ways", async () => {
    const user = userEvent.setup();
    render(<Opener />);
    await user.click(screen.getByRole("button", { name: "open" }));
    await user.tab();
    expect(screen.getByRole("button", { name: "save" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("textbox", { name: "title" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "save" })).toHaveFocus();
  });

  it("closes on Escape and gives the focus back", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Opener onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "open" }));
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "open" })).toHaveFocus();
  });
});

it("draws an icon as thick as asked", () => {
  const { container } = render(<Icon name="brand" stroke={2.2} />);
  expect(container.querySelector("svg")).toHaveAttribute("stroke-width", "2.2");
});

it("draws an icon that screen readers skip", () => {
  const { container } = render(<Icon name="search" />);
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});

describe("the overlays' look", () => {
  it("lets a tall dialog scroll inside the window", async () => {
    const css = (await import("./ui.css?raw")).default;
    expect(css).toMatch(/\.dialog-backdrop\s*\{[^}]*overflow: auto/);
  });

  it("gives a dialog and a panel corner dots and a dotted backdrop", async () => {
    const css = (await import("./ui.css?raw")).default;
    expect(css).toContain(".dialog::before");
    expect(css).toContain(".panel::before");
    expect(css).toMatch(/\.dialog-backdrop\s*\{[^}]*radial-gradient/);
    expect(css).toMatch(/\.banner\s*\{[^}]*1px dotted var\(--amber\)/);
  });

  it("uses the same shadow for a toast as for what floats over the board", async () => {
    const css = (await import("./ui.css?raw")).default;
    expect(css).toMatch(/\.toast\s*\{[^}]*box-shadow: var\(--lift\)/);
  });
});

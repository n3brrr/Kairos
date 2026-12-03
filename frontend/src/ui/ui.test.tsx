import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { messages } from "../messages";
import { Avatar, ProjectBadge } from "./Avatar";
import { Id, PriorityChip, StatusChip } from "./chips";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { Progress } from "./Progress";

describe("chips", () => {
  it("names a status as the catalog does", () => {
    render(<StatusChip status="in_review" />);
    expect(screen.getByText(messages.statuses.in_review)).toBeInTheDocument();
  });

  it("shows a priority", () => {
    render(<PriorityChip priority="P0" />);
    expect(screen.getByText("P0")).toBeInTheDocument();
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

  it("badges a project with the first letter of its title", () => {
    render(
      <ProjectBadge
        project={{ id: "kairos", title: "japanese N4", area: "x", status: "active" }}
      />,
    );
    expect(screen.getByText("J")).toBeInTheDocument();
  });
});

describe("Progress", () => {
  const width = () =>
    (screen.getByRole("progressbar").firstElementChild as HTMLElement).style.width;

  it.each([
    [1, 4, "25%"],
    [0, 0, "0%"],
    [9, 3, "100%"],
  ])("draws %i of %i as %s", (value, max, drawn) => {
    render(<Progress value={value} max={max} label="criteria" />);
    expect(screen.getByRole("progressbar", { name: "criteria" })).toBeInTheDocument();
    expect(width()).toBe(drawn);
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

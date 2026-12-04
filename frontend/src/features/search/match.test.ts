import { AGENTS, PROJECTS, task } from "../../test/board";
import { search } from "./match";

const data = {
  tasks: [
    task({ id: "x1", title: "About login", labels: [] }),
    task({ id: "log-9", title: "Something" }),
    task({ id: "x2", title: "Other", labels: ["Login"] }),
  ],
  projects: PROJECTS,
  agents: AGENTS,
};

describe("search", () => {
  it("ranks an id prefix, then a title, then a label, whatever the case", () => {
    expect(search("LOG", data).map((r) => r.id)).toEqual(["log-9", "x1", "x2"]);
  });

  it("finds projects and agents, and says where each leads", () => {
    expect(search("kair", data)).toContainEqual({
      kind: "project",
      id: "kairos",
      title: "Kairos",
      href: "/kanban/kairos",
    });
    expect(search("a1", data)).toContainEqual({
      kind: "agent",
      id: "a1",
      title: "a1",
      href: "/others",
    });
  });

  it("gives nothing for a blank query, at most twenty, and takes any characters", () => {
    expect(search("  ", data)).toEqual([]);
    const many = Array.from({ length: 30 }, (_, n) => task({ id: `m${n}`, title: "same" }));
    expect(search("same", { ...data, tasks: many })).toHaveLength(20);
    expect(search("(.*", data)).toEqual([]);
  });
});

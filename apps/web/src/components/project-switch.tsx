import { useQuery } from "@tanstack/react-query";
import { currentProject, openProject } from "../lib/projects.ts";
import { projectsQuery } from "../lib/queries.ts";

export function ProjectSwitch() {
  const { data: projects = [] } = useQuery(projectsQuery());
  const project = currentProject();
  const names = projects.includes(project) ? projects : [project, ...projects];
  if (names.length === 1) return null;

  return (
    <select
      aria-label="Project"
      value={project}
      onChange={(event) => openProject(event.target.value)}
      className="h-6.5 max-w-40 rounded-md bg-transparent px-1.5 text-ink hover:bg-hover"
    >
      {names.map((name) => (
        <option key={name}>{name}</option>
      ))}
    </select>
  );
}

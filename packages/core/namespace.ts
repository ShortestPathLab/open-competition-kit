export const stem = "open-competition-kit/namespace" as const;

export const namespaces = [
  `${stem}/job`,
  `${stem}/job/output`,
  `${stem}/user`,
  `${stem}/user/secret`,
  // A file's owner. A submission's attachment outlives the jobs that read it, so
  // files need an owner that is not a job.
  `${stem}/submission`,
  // State a package keeps about a whole track rather than about anything in it:
  // a standing computed from every result, say, which belongs to no one job.
  `${stem}/track`,
] as const;

export type Namespace = (typeof namespaces)[number];

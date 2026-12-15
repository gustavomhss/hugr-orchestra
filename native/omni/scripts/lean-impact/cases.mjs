export const tasks = [
  ["git", "status"],
  ["git", "diff", "--", "README.md"],
  ["rg", "-n", "-j", "1", "--no-heading", "--color=never", "readonly", "src"],
  ["git", "log", "-1", "--oneline"],
];
export const failure = ["git", "show", "missing-HuGR-real-host-ref"];

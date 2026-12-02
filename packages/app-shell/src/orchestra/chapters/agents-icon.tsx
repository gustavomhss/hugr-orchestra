const paths = {
  search: "M10.5 10.5 15 15M12 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
  team: "M10 14v-1a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v1m12 0v-1a3 3 0 0 0-2-2.83M9 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3-2.8a3 3 0 0 1 0 5.6",
  arrow: "M3 8h10M9 4l4 4-4 4",
  back: "M13 8H3m4-4L3 8l4 4",
  plus: "M8 3v10M3 8h10",
  overview: "M2 2h5v5H2zm7 0h5v5H9zM2 9h5v5H2zm7 0h5v5H9z",
  prompt: "M4 1.5h6l3 3v10H4zM9 1.5V5h4M6 8h5m-5 3h4",
  tools: "m10 3 1.5 1.5L14 2a4 4 0 0 1-5 5l-6 6a1.4 1.4 0 0 1-2-2l6-6a4 4 0 0 1 5-5Z",
  toolkit: "M2 5h12v9H2zM5 5V2h6v3M2 9h12M6 9v2h4V9",
  skills: "M3 3h10v3H3zM8 6v3M4 9h8M4 9v3m8-3v3M2 12h4v3H2zm8 0h4v3h-4z",
  memory: "M13 5a5.5 5.5 0 1 0 .4 5M13 1v4H9M8 5v3l2 1",
  model: "m8 1 6 3.5v7L8 15l-6-3.5v-7Zm0 7 6-3.5M8 8 2 4.5M8 8v7",
  chevron: "m5 3 5 5-5 5",
  check: "m3 8 3 3 7-7",
  close: "m4 4 8 8m0-8-8 8",
} as const

/** Small line icons share one optical weight across the agent directory and editor. */
export function AgentIcon(props: { name: keyof typeof paths; class?: string }) {
  return (
    <svg
      class={`agents-ic ${props.class ?? ""}`}
      data-directional={props.name === "arrow" || props.name === "back" || props.name === "chevron" || undefined}
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path d={paths[props.name]} />
    </svg>
  )
}

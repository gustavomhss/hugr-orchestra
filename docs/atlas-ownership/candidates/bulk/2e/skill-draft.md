# .

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The package-local 'test' script maps to "echo 'do not run tests from root' && exit 1". This is the declared recipe, not a recorded pass.
  Source: git "package.json" @ 5675b69d884bec39d1d33a3c0a066e99d64122c4 L25–25

- The package-local 'typecheck' script maps to 'bun turbo typecheck'. This is the declared recipe, not a recorded pass.
  Source: git "package.json" @ 5675b69d884bec39d1d33a3c0a066e99d64122c4 L19–19

- The root uses Bun 1.3.14. Start the CLI with bun run dev; the separate desktop, web and Storybook scripts select different workspaces.
  Source: git "package.json" @ 5675b69d884bec39d1d33a3c0a066e99d64122c4 L7–12

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.

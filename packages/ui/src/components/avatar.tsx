import { type ComponentProps, splitProps, Show } from "solid-js"
import { avatarInitial, createAvatarSource } from "./avatar-source"


export interface AvatarProps extends ComponentProps<"div"> {
  fallback: string
  src?: string
  background?: string
  foreground?: string
  size?: "small" | "normal" | "large"
}

export function Avatar(props: AvatarProps) {
  const [split, rest] = splitProps(props, [
    "fallback",
    "src",
    "background",
    "foreground",
    "size",
    "class",
    "classList",
    "style",
  ])
  const image = createAvatarSource(() => split.src)
  return (
    <div
      {...rest}
      data-component="avatar"
      data-size={split.size || "normal"}
      data-has-image={image.src() ? "" : undefined}
      classList={{
        ...split.classList,
        [split.class ?? ""]: !!split.class,
      }}
      style={{
        ...(typeof split.style === "object" ? split.style : {}),
        ...(!image.src() && split.background ? { "--avatar-bg": split.background } : {}),
        ...(!image.src() && split.foreground ? { "--avatar-fg": split.foreground } : {}),
      }}
    >
      <Show when={image.src()} keyed fallback={avatarInitial(split.fallback)}>
        {(src) => <img src={src} alt="" draggable={false} data-slot="avatar-image" onError={() => image.fail(src)} />}
      </Show>
    </div>
  )
}

import { type ComponentProps, splitProps, Show } from "solid-js"
import "./avatar-v2.css"
import { avatarInitial, createAvatarSource } from "../../components/avatar-source"


export interface AvatarProps extends ComponentProps<"div"> {
  fallback: string
  src?: string
  background?: string
  foreground?: string
  size?: "small" | "normal" | "large"
  kind?: "user" | "org"
}

export function Avatar(props: AvatarProps) {
  const [split, rest] = splitProps(props, [
    "fallback",
    "src",
    "background",
    "foreground",
    "size",
    "kind",
    "class",
    "classList",
    "style",
  ])
  const image = createAvatarSource(() => split.src)
  return (
    <div
      {...rest}
      data-component="avatar-v2"
      data-size={split.size || "large"}
      data-kind={split.kind || "user"}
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

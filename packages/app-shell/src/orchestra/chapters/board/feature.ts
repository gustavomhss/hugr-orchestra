// Native Board is an explicit development-only feature; production keeps the existing Board.
export const nativeBoardEnabled = import.meta.env.DEV && import.meta.env.VITE_ORCHESTRA_NATIVE_BOARD === "1"

import { useRef, useState } from "react"
import { Camera, Loader2, Trash2, Upload } from "lucide-react"
import { Avatar } from "@/components/AppShell"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shadcn/dropdown-menu"
import { errorMessage } from "@/lib/format"
import type { UserProfile } from "@/lib/types"
import { profileService } from "../services/profileService"

const ACCEPT = "image/jpeg,image/png,image/webp"
/** Larger files are refused before reading them; the photo is shrunk to 256x256 anyway. */
const MAX_FILE_BYTES = 10 * 1024 * 1024
const OUTPUT_SIZE = 256

/** Centre-crops the picture to a square and returns a 256x256 JPEG data URL. */
async function toSquareJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    if (!side) throw new Error("That file is not a valid image.")
    const canvas = document.createElement("canvas")
    canvas.width = OUTPUT_SIZE
    canvas.height = OUTPUT_SIZE
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Your browser could not process the image.")
    ctx.fillStyle = "#ffffff" // transparent PNGs get a white background instead of black
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
    return canvas.toDataURL("image/jpeg", 0.85)
  } catch (err) {
    throw err instanceof Error && err.message !== "" ? err : new Error("That file is not a valid image.")
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The large profile avatar, editable (Module 1). With no photo, clicking it opens the file picker;
 * with a photo, it opens a small menu (Upload new photo / Remove photo).
 * The photo is resized in the browser, then saved through POST /api/profile/photo.
 */
export function ProfilePhotoEditor({
  name,
  url,
  onSaved,
  onError,
}: {
  name: string
  url: string | null
  onSaved: (profile: UserProfile, message: string) => void
  onError: (message: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null)

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = "" // so picking the same file again still fires onChange
    if (!file) return
    if (!ACCEPT.split(",").includes(file.type)) return onError("Choose a JPG, PNG or WebP image.")
    if (file.size > MAX_FILE_BYTES) return onError("That image is over 10 MB. Choose a smaller one.")
    setBusy("upload")
    try {
      const photo = await toSquareJpeg(file)
      onSaved(await profileService.uploadPhoto(photo), "Profile photo updated.")
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const remove = async () => {
    setBusy("remove")
    try {
      onSaved(await profileService.removePhoto(), "Profile photo removed.")
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const openPicker = () => input.current?.click()

  // The avatar itself is the control: a small camera badge marks it as editable.
  const trigger = (
    <button
      type="button"
      onClick={url ? undefined : openPicker}
      disabled={busy !== null}
      aria-label={url ? "Profile photo options" : "Add profile photo"}
      className="group relative shrink-0 self-start rounded-lg outline-none [&_[data-slot=avatar]]:size-20 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-wait"
    >
      <Avatar name={name} url={url} large />
      {/* Hover veil (desktop) */}
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-lg bg-black/0 transition-colors group-hover:bg-black/25 group-disabled:bg-black/40"
      />
      {busy && (
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-white">
          <Loader2 className="size-5 animate-spin" />
        </span>
      )}
      <span
        aria-hidden="true"
        className="absolute -right-1.5 -bottom-1.5 flex size-8 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-sm"
      >
        <Camera className="size-4" />
      </span>
    </button>
  )

  return (
    <>
      {url ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={8} className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Profile photo</span>
                <span className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 10 MB</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-10" onSelect={openPicker}>
              <Upload aria-hidden="true" /> Upload new photo
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-10" variant="destructive" onSelect={() => void remove()}>
              <Trash2 aria-hidden="true" /> Remove photo
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        trigger
      )}
      <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files?.[0])} />
    </>
  )
}

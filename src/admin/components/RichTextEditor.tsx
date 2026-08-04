import { useCallback, useEffect, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { api } from "../lib/api";

interface Props {
  value: unknown;
  onChange: (json: unknown, html: string) => void;
  editable?: boolean;
  onUploadError?: (message: string) => void;
}

export function RichTextEditor({ value, onChange, editable = true, onUploadError }: Props) {
  const uploading = useRef(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
        HTMLAttributes: {
          loading: "lazy",
        },
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: "noopener noreferrer",
        },
      }),
      Placeholder.configure({
        placeholder: "Write your article… Type / paste images anywhere between paragraphs.",
      }),
    ],
    content: (value as object) || { type: "doc", content: [{ type: "paragraph" }] },
    editable,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getJSON(), ed.getHTML());
    },
    editorProps: {
      attributes: {
        class: "tiptap",
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of items) {
          if (item.type.startsWith("image/")) {
            event.preventDefault();
            const file = item.getAsFile();
            if (file) void uploadAndInsert(file);
            return true;
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (!files?.length) return false;
        const image = Array.from(files).find((f) => f.type.startsWith("image/"));
        if (!image) return false;
        event.preventDefault();
        void uploadAndInsert(image);
        return true;
      },
    },
  });

  const uploadAndInsert = useCallback(
    async (file: File) => {
      if (!editor || uploading.current || !editable) return;
      uploading.current = true;
      try {
        const res = await api.uploadMedia(file);
        editor.chain().focus().setImage({ src: res.data.url, alt: res.data.alt || file.name }).run();
        onChange(editor.getJSON(), editor.getHTML());
      } catch (err) {
        onUploadError?.(err instanceof Error ? err.message : "Image upload failed");
      } finally {
        uploading.current = false;
      }
    },
    [editor, editable, onChange, onUploadError],
  );

  // Sync external value only when editor is empty / first load — avoid cursor jumps
  const hydrated = useRef(false);
  useEffect(() => {
    if (!editor || hydrated.current) return;
    if (value) {
      editor.commands.setContent(value as object);
      hydrated.current = true;
    }
  }, [editor, value]);

  useEffect(() => {
    if (editor) editor.setEditable(editable);
  }, [editor, editable]);

  if (!editor) return <div className="muted">Loading editor…</div>;

  const setLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL", prev || "https://");
    if (url === null) return;
    if (url === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url, target: "_blank" }).run();
  };

  const pickImage = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void uploadAndInsert(file);
    };
    input.click();
  };

  return (
    <div className="editor-shell">
      {editable && (
        <div className="editor-toolbar">
          <button
            type="button"
            className={editor.isActive("paragraph") ? "is-active" : ""}
            onClick={() => editor.chain().focus().setParagraph().run()}
          >
            P
          </button>
          <button
            type="button"
            className={editor.isActive("heading", { level: 1 }) ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          >
            H1
          </button>
          <button
            type="button"
            className={editor.isActive("heading", { level: 2 }) ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            H2
          </button>
          <button
            type="button"
            className={editor.isActive("heading", { level: 3 }) ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            H3
          </button>
          <span className="divider" />
          <button
            type="button"
            className={editor.isActive("bold") ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            Bold
          </button>
          <button
            type="button"
            className={editor.isActive("italic") ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            Italic
          </button>
          <span className="divider" />
          <button
            type="button"
            className={editor.isActive("bulletList") ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            • List
          </button>
          <button
            type="button"
            className={editor.isActive("orderedList") ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            1. List
          </button>
          <button
            type="button"
            className={editor.isActive("blockquote") ? "is-active" : ""}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            Quote
          </button>
          <span className="divider" />
          <button type="button" className={editor.isActive("link") ? "is-active" : ""} onClick={setLink}>
            Link
          </button>
          <button type="button" onClick={pickImage}>
            Image
          </button>
          <span className="divider" />
          <button type="button" onClick={() => editor.chain().focus().undo().run()}>
            Undo
          </button>
          <button type="button" onClick={() => editor.chain().focus().redo().run()}>
            Redo
          </button>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}

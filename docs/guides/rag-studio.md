# Rag Studio

Rag Studio is for documents you admit. It is not a second chat, and it does not index the project source. That stays in Atlas.

## What you can see

Rag Studio opens on **Files**. Select a file to read its chunks alongside the inventory. The **Question** tab puts the
source passage beside the retrieval trace and the revision it describes. **Maintain** groups the pipeline, the
four maintenance passes and saved-question comparison. Switching tabs keeps the open file and question within the current folder.

The Files section lists every admitted file as exactly one of read, failed, or not yet read. Open a file and the chunk boundaries are painted on the source text.

The Question section turns on exactly one of four lights: not in the documents, search missed it, dropped before the model, or sent. Sent means the chunk was in the block that would go to a model. It does not mean the model used it. When fewer matches than the limit, the screen says retrieval is unnecessary. The header says embedding is off until you name a model. After that, it names the model. It still does not claim the model used the chunk.

Maintain describes the retrieval pipeline. Parser and tokenizer are shown, stored, and hashed. They do not change how files are divided into chunks. Chunk boundaries control that division, and the chunk limit controls how many enter the model block. Word search stays on. You select an OpenRouter model; nothing is chosen for you. Dimension, number type and metric control the stored embeddings (vectors). Fusion combines the word and vector rankings after embeddings are generated. Until you select a model, embedding stays off.

Four passes stay separate: **Read again**, **Rebuild chunks**, **Regenerate embeddings** and **Remove orphaned chunks**. Read again refreshes the file without rebuilding chunks. Rebuild chunks divides the file using the current boundary. Regenerate embeddings writes vectors for the selected model beside the chunks, outside `.atlas/`; it does not rebuild the chunks. It requires a model and an OpenRouter key. Remove orphaned chunks deletes only chunks whose source file left the corpus. No pass starts another pass implicitly.

Compare saved questions only when one of parser, boundary, tokenizer, the chunk count, or the embedding model changed.

## What does not enter

Opening a folder through a symbolic link and through its real path uses one corpus, including on Windows. Files in a neighboring folder need external-directory permission.

A folder outside any Git repository keeps that folder's own corpus. A path inside the project source tree is refused, including a path that only becomes project source after it is made canonical. Nothing is written under `.atlas/`. There is no preamble switch and no reranker.

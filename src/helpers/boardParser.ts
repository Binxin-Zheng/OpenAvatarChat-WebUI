/**
 * Streaming parser that splits LLM text output into spoken text and blackboard content.
 * Handles incremental chunks where [BOARD]...[/BOARD] tags may arrive across multiple chunks.
 */
export class BoardParser {
  private buffer = ''

  /**
   * Feed a new chunk of text from the streaming LLM output.
   * Returns parsed spoken text and any complete board blocks found.
   */
  feed(chunk: string): { spoken: string; boardBlocks: string[] } {
    this.buffer += chunk
    const result: { spoken: string; boardBlocks: string[] } = {
      spoken: '',
      boardBlocks: [],
    }

    // Extract all complete [BOARD]...[/BOARD] blocks
    while (true) {
      const openIdx = this.buffer.indexOf('[BOARD]')
      const closeIdx = this.buffer.indexOf('[/BOARD]')

      if (openIdx === -1) {
        // No board tag at all — everything is spoken text
        result.spoken += this.buffer
        this.buffer = ''
        break
      }

      if (closeIdx === -1) {
        // Open tag found but no close tag yet — flush spoken text before the tag, keep the rest buffered
        result.spoken += this.buffer.slice(0, openIdx)
        this.buffer = this.buffer.slice(openIdx)
        break
      }

      if (openIdx < closeIdx) {
        // Complete block found
        result.spoken += this.buffer.slice(0, openIdx)
        const boardContent = this.buffer.slice(openIdx + '[BOARD]'.length, closeIdx).trim()
        if (boardContent) {
          result.boardBlocks.push(boardContent)
        }
        this.buffer = this.buffer.slice(closeIdx + '[/BOARD]'.length)
      } else {
        // Malformed: close before open — flush up to close as spoken
        result.spoken += this.buffer.slice(0, closeIdx + '[/BOARD]'.length)
        this.buffer = this.buffer.slice(closeIdx + '[/BOARD]'.length)
      }
    }

    return result
  }

  /**
   * Flush any remaining buffered content as spoken text.
   * Call this when the stream ends.
   */
  flush(): { spoken: string; boardBlocks: string[] } {
    const remaining = this.buffer
    this.buffer = ''
    return { spoken: remaining, boardBlocks: [] }
  }

  reset() {
    this.buffer = ''
  }
}

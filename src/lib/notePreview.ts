/** The start of a note as plain text, for list rows: no repeated title, no Markdown syntax. */
export function notePreview(content: string, title: string, maxLength = 220): string {
  const lines = content
    .replace(/^---\n[\s\S]*?\n---\n/, '') // frontmatter
    .replace(/^(```|~~~)[\s\S]*?(^\1|(?![\s\S]))/gm, '') // code and diagram blocks
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '') // images and embeds
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // [[wikilinks]]
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // [links](url)
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*(#{1,6}\s+|>\s*(\[![a-z]+\]\s*)?|[-*+]\s+(\[[ x]\]\s*)?|\d+\.\s+)/i, '')
        .replace(/(\*\*|__|~~|==|`)/g, '')
        .trim(),
    )
    .filter((line) => line && !/^[-*_|: ]+$/.test(line))

  if (lines[0]?.toLowerCase() === title.trim().toLowerCase()) lines.shift()
  return lines.join(' ').slice(0, maxLength)
}

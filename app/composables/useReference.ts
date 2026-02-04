// composables/useReferences.ts
import type { Reference } from '../../types/content'

/**
 * Composable puro para operaciones con referencias en el contenido de TipTap
 */
export function useReferences() {
  /**
   * Actualiza todas las referencias con un ID específico en un contenido JSON de TipTap
   */
  function updateReferenceInContent(
    content: any,
    refId: string,
    newName: string
  ): boolean {
    let updated = false

    function traverse(node: any) {
      if (node.type === 'reference' && node.attrs?.id === refId) {
        node.attrs.name = newName
        updated = true
      }

      if (node.content) {
        node.content.forEach(traverse)
      }
    }

    traverse(content)
    return updated
  }

  /**
   * Extrae todos los IDs de referencias usados en un contenido
   */
  function extractReferenceIds(content: any): string[] {
    const ids = new Set<string>()

    function traverse(node: any) {
      if (node.type === 'reference' && node.attrs?.id) {
        ids.add(node.attrs.id)
      }

      if (node.content) {
        node.content.forEach(traverse)
      }
    }

    traverse(content)
    return Array.from(ids)
  }

  /**
   * Cuenta cuántas veces aparece una referencia en el contenido
   */
  function countReferenceUsage(content: any, refId: string): number {
    let count = 0

    function traverse(node: any) {
      if (node.type === 'reference' && node.attrs?.id === refId) {
        count++
      }

      if (node.content) {
        node.content.forEach(traverse)
      }
    }

    traverse(content)
    return count
  }

  /**
   * Reemplaza una referencia por texto plano en el contenido
   * Útil cuando se elimina una referencia
   */
  function replaceReferenceWithText(
    content: any,
    refId: string,
    text: string
  ): boolean {
    let updated = false

    function traverse(node: any, parent: any, index: number) {
      if (node.type === 'reference' && node.attrs?.id === refId) {
        // Reemplazar el nodo de referencia por un nodo de texto
        parent.content[index] = {
          type: 'text',
          text: text
        }
        updated = true
      }

      if (node.content) {
        node.content.forEach((child: any, idx: number) =>
          traverse(child, node, idx)
        )
      }
    }

    if (content.content) {
      content.content.forEach((child: any, idx: number) =>
        traverse(child, content, idx)
      )
    }

    return updated
  }

  return {
    updateReferenceInContent,
    extractReferenceIds,
    countReferenceUsage,
    replaceReferenceWithText
  }
}

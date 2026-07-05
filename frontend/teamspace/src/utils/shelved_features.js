/**
 * Shelved Mermaid functionality from WorkflowEditor.js
 * Moved here as requested to rethink the editor with a visual shape-based approach.
 */

export const MermaidUtils = {
    exportToMermaid(nodes, edges) {
        let mermaid = 'graph TD\n';

        nodes.forEach(node => {
            const nodeId = node.id.replace(/[^a-zA-Z0-9]/g, '');
            const label = node.label.replace(/\n/g, '<br/>');
            mermaid += `    ${nodeId}["${label}"]\n`;
        });

        edges.forEach(edge => {
            const fromId = edge.from.replace(/[^a-zA-Z0-9]/g, '');
            const toId = edge.to.replace(/[^a-zA-Z0-9]/g, '');
            const label = edge.label ? `|${edge.label}|` : '';
            mermaid += `    ${fromId} -->${label} ${toId}\n`;
        });

        return mermaid;
    },

    parseMermaid(mermaidCode) {
        const lines = mermaidCode.split('\n').filter(l => l.trim());
        const nodes = [];
        const edges = [];

        lines.forEach(line => {
            const trimmed = line.trim();
            if (trimmed.startsWith('graph')) return;

            // Parse node: A["Label"]
            const nodeMatch = trimmed.match(/(\w+)\["([^"]+)"\]/);
            if (nodeMatch) {
                nodes.push({ id: nodeMatch[1], label: nodeMatch[2] });
            }

            // Parse edge: A -->|label| B or A --> B
            const edgeMatch = trimmed.match(/(\w+)\s*-->(?:\|([^|]+)\|)?\s*(\w+)/);
            if (edgeMatch) {
                edges.push({
                    from: edgeMatch[1],
                    to: edgeMatch[3],
                    label: edgeMatch[2] || ''
                });
            }
        });

        return { nodes, edges };
    }
};

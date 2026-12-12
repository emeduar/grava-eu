# Design system

Tokens em `app/globals.css`; componentes em `components/ui`.

| Papel | Claro | Escuro |
| --- | --- | --- |
| Fundo | Branco gelo `#F7F8F5` | `#0A1F19` |
| Superfície (cards) | Branco `#FFFFFF` | `#102D25` |
| Texto | Grafite `#202421` | Branco gelo |
| Texto secundário | `#5B635E` (contraste AA) | `#A9B3AC` |
| Primária | Verde petróleo `#143D32` | Verde-limão `#C4FC8D` |
| Destaque | Verde-limão `#C4FC8D` sobre verde profundo `#0C2820` | igual |
| Gravação | Vermelho `#EF4444` | igual |
| Atenção | Amarelo `#F59E0B` | igual |

O cinza neutro `#8B938D` da paleta não atinge contraste AA para texto pequeno sobre fundo claro, por isso é usado em bordas e elementos decorativos; o texto secundário usa um tom mais escuro da mesma família.

Tipografia: Geist (texto) e Geist Mono. Raio base 14 px. Sombras discretas (`shadow-soft`). Animações respeitam `prefers-reduced-motion`.

Componentes: Button (default, accent, record, secondary, outline, ghost, destructive, link), Input, Label, Card, Badge, Alert, Skeleton, Progress, EmptyState, Separator, ThemeToggle, Waveform, Logo.

O botão de gravação é o elemento principal: vermelho, no centro da barra inferior do celular e no topo da barra lateral no desktop.

const c=n=>`rgb(var(--${n}) / <alpha-value>)`;
export default {content:['./index.html','./src/**/*.{js,jsx}'],darkMode:'class',
theme:{extend:{colors:{bg:c('bg'),panel:c('panel'),tx:c('tx'),mu:c('mu'),line:c('line'),violet:{DEFAULT:'#7c5cff'},azure:{DEFAULT:'#3b82f6'}},
fontFamily:{sans:['Geist','Inter','system-ui','sans-serif'],mono:['"JetBrains Mono"','ui-monospace','monospace']}}}}

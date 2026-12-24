import { BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js'

// Только нужные части библиотеки. Файл загружается отдельно, когда открыт отчёт с графиками.
Chart.register(BarController, BarElement, CategoryScale, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip)
Chart.defaults.font.family = 'Roboto, sans-serif'
export { Chart }

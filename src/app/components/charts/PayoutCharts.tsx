import { Stack, Card, Table, Skeleton, Box } from '@chakra-ui/react';
import {
  Chart as ChartJS,
  LinearScale,
  PointElement,
  LineElement,
  ScatterController,
  Tooltip,
  Legend,
  TooltipItem,
} from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';
import React, { useCallback, useMemo } from 'react';

import { PayoutData } from '../../../types';
import {
  useRoundStore,
  useBetBinaries,
  useWinningBetBinary,
  useTotalBetAmounts,
} from '../../stores';
import { amountAbbreviation, displayAsPercent, getMaxSmartPercentDecimals } from '../../util';
import AnimatedNumber from '../ui/AnimatedNumber';
import TextTooltip from '../ui/TextTooltip';

import PayoutScatter from './PayoutScatter';

import { useColorMode } from '@/components/ui/color-mode';

ChartJS.register(
  LinearScale,
  PointElement,
  LineElement,
  ScatterController,
  Tooltip,
  Legend,
  annotationPlugin,
);

interface ChartPoint {
  x: number;
  y: number;
}

interface ChartDataset {
  data: ChartPoint[];
  borderColor: string;
  backgroundColor: string;
  pointBackgroundColor?: string | string[];
  pointBorderColor?: string | string[];
}

interface ChartData {
  datasets: ChartDataset[];
}

interface ScaleOptions {
  ticks?: {
    callback?: (value: number) => string | number;
    color?: string;
  };
  grid?: {
    borderColor?: string;
    color?: string;
  };
  min?: number;
  max?: number;
}

interface ChartOptions {
  responsive?: boolean;
  maintainAspectRatio?: boolean;
  plugins: {
    legend: {
      display: boolean;
    };
    annotation: {
      annotations: {
        doubleProfit: {
          type: string;
          xMin: number;
          xMax: number;
          borderColor: string;
          borderWidth: number;
        };
        breakEven: {
          type: string;
          xMin: number;
          xMax: number;
          borderColor: string;
          borderWidth: number;
        };
      };
    };
    tooltip: {
      displayColors: boolean;
      callbacks: {
        label: (context: TooltipItem<'scatter'>) => string[];
      };
    };
  };
  elements: {
    point: {
      radius: number;
    };
  };
  interaction: {
    mode: 'index' | 'dataset' | 'point' | 'nearest' | 'x' | 'y';
    intersect: boolean;
  };
  animation: {
    duration: number;
  };
  scales: {
    x: ScaleOptions;
    y: ScaleOptions;
  };
}

// this element contains the odds/winnings tables + charts

const PayoutCharts: React.FC = React.memo(() => {
  const hasRoundData = useRoundStore(state => state.roundData !== null);

  const betBinaries = useBetBinaries();
  const winningBetBinary = useWinningBetBinary();

  const calculationsData = useRoundStore(state => state.calculations);

  const totalBetAmount = useTotalBetAmounts();
  const { colorMode } = useColorMode();
  const isDarkLikeMode = colorMode !== 'light';

  const makeChart = useCallback(
    (
      title: string,
      data: PayoutData[] | undefined,
      probabilityDecimals: number,
    ): React.ReactElement | null => {
      if (!data) {
        return null;
      }

      const points: ChartPoint[] = [];
      let winningPointIndex = -1;

      // Find the winning point
      if (winningBetBinary > 0) {
        winningPointIndex = data.findIndex(
          dataObj =>
            (title === 'Odds' && calculationsData.totalWinningOdds === dataObj.value) ||
            (title === 'Winnings' && calculationsData.totalWinningPayoff === dataObj.value),
        );
      }

      for (const dataObj of data) {
        points.push({
          x: dataObj.value,
          y: dataObj.probability,
        });
      }

      // Create colors array for the points
      const pointColors = Array(points.length).fill(
        isDarkLikeMode ? '#ff79c6' : 'rgb(255, 85, 85)',
      );

      // Set winning point color if it exists
      if (winningPointIndex >= 0) {
        pointColors[winningPointIndex] = 'rgb(80, 250, 123)';
      }

      const chartData: ChartData = {
        datasets: [
          {
            data: points,
            borderColor: isDarkLikeMode ? '#ff79c6' : 'rgb(255, 85, 85)',
            backgroundColor: isDarkLikeMode ? '#ff79c6' : 'rgb(255, 85, 85)',
            pointBackgroundColor: pointColors,
            pointBorderColor: pointColors,
          },
        ],
      };

      // this will be our "double units/profit" line
      let breakEven = 0;
      let doubleProfit = 0;
      let type = 'units';

      if (title === 'Odds') {
        const validBets = Array.from(betBinaries.values()).filter((x: number) => x > 0);

        breakEven = validBets.length;
        doubleProfit = 2 * breakEven;
      } else if (title === 'Winnings') {
        breakEven = totalBetAmount;
        doubleProfit = totalBetAmount * 2;
        type = 'NP';
      }

      const options: ChartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false,
          },
          annotation: {
            annotations: {
              doubleProfit: {
                type: 'line',
                xMin: doubleProfit,
                xMax: doubleProfit,
                borderColor: 'rgb(80, 250, 123)',
                borderWidth: 2,
              },
              breakEven: {
                type: 'line',
                xMin: breakEven,
                xMax: breakEven,
                borderColor: isDarkLikeMode ? '#fff' : '#000',
                borderWidth: 2,
              },
            },
          },
          tooltip: {
            displayColors: false,
            callbacks: {
              label: function (context: TooltipItem<'scatter'>): string[] {
                return [
                  `${context!.parsed!.x!.toLocaleString()} ${type}`,
                  `${displayAsPercent(context!.parsed!.y!, probabilityDecimals)}`,
                ];
              },
            },
          },
        },
        elements: {
          point: {
            radius: 4,
          },
        },
        interaction: {
          mode: 'index',
          intersect: false,
        },
        animation: {
          duration: 0,
        },
        scales: {
          x: {
            ticks: {
              callback: value => amountAbbreviation(value),
            },
          },
          y: {
            min: 0.0,
            max: 1.0 + Number.EPSILON, // epsilon because without it, anything with a value of 1.0 is cut off
          },
        },
      };

      // add custom dark mode changes to options
      if (isDarkLikeMode) {
        // Update grid colors but no need to update point colors as they're already set
        const gridLineColor = '#6272a4';
        const textColor = '#ffffff';

        if (!options.scales.x.grid) {
          options.scales.x.grid = {};
        }
        options.scales.x.grid.borderColor = gridLineColor;
        options.scales.x.grid.color = gridLineColor;

        if (!options.scales.x.ticks) {
          options.scales.x.ticks = {};
        }
        options.scales.x.ticks.color = textColor;

        if (!options.scales.y.grid) {
          options.scales.y.grid = {};
        }
        options.scales.y.grid.borderColor = gridLineColor;
        options.scales.y.grid.color = gridLineColor;

        if (!options.scales.y.ticks) {
          options.scales.y.ticks = {};
        }
        options.scales.y.ticks.color = textColor;
      }

      return (
        <Box w="full" h={{ base: '160px', md: '180px' }} pt={2} overflow="hidden">
          {/* @ts-expect-error react-chartjs-2 prop types diverge from chart.js types */}
          <PayoutScatter data={chartData} options={options} />
        </Box>
      );
    },
    [betBinaries, totalBetAmount, isDarkLikeMode, winningBetBinary, calculationsData],
  );

  const makeTable = useCallback(
    (title: string, data: PayoutData[] | undefined): React.ReactElement | null => {
      if (!data) {
        data = [];
      }

      const probabilityDecimals = getMaxSmartPercentDecimals(data.map(d => d.probability));
      const cumulativeDecimals = getMaxSmartPercentDecimals(data.map(d => d.cumulative || 0));
      const tailDecimals = getMaxSmartPercentDecimals(data.map(d => d.tail || 0));

      const { totalWinningOdds, totalWinningPayoff } = calculationsData;

      // Rows are keyed by position (not by their payout value) so that when the
      // underlying odds tick and every outcome's value shifts, each row stays
      // mounted at its slot - which is what lets the AnimatedNumber cells tween
      // from their old value to the new one instead of remounting and snapping.
      const tableRows = data.map((dataObj, rowIndex) => {
        let bgColor: string | undefined = undefined;

        if (
          winningBetBinary > 0 &&
          ((title === 'Odds' && totalWinningOdds === dataObj.value) ||
            (title === 'Winnings' && totalWinningPayoff === dataObj.value))
        ) {
          if (dataObj.value === 0) {
            bgColor = 'nfc-red';
          } else {
            bgColor = 'nfc-green';
          }
        }

        // The row set can shrink and regrow (bet sets changing size, round
        // switches), so a row at position N can unmount and remount later with
        // different data - persistKey lets its numbers recover the last value
        // shown at that slot and animate from there instead of snapping.
        const persistPrefix = `payout-chart-${title}-${rowIndex}`;

        return (
          <Table.Row
            // eslint-disable-next-line react/no-array-index-key
            key={`payout-chart-row-${title}-${rowIndex}`}
            {...(bgColor && { layerStyle: 'fill.subtle', colorPalette: bgColor })}
          >
            <Table.Cell textAlign="end">
              <AnimatedNumber
                value={dataObj.value}
                precision={0}
                persistKey={`${persistPrefix}-value`}
              />
            </Table.Cell>
            <Table.Cell textAlign="end">
              <TextTooltip
                text={
                  <AnimatedNumber
                    value={dataObj.probability}
                    format={v => displayAsPercent(v, probabilityDecimals)}
                    persistKey={`${persistPrefix}-probability`}
                  />
                }
                content={displayAsPercent(dataObj.probability)}
              />
            </Table.Cell>
            <Table.Cell textAlign="end">
              <TextTooltip
                text={
                  <AnimatedNumber
                    value={dataObj.cumulative || 0}
                    format={v => displayAsPercent(v, cumulativeDecimals)}
                    persistKey={`${persistPrefix}-cumulative`}
                  />
                }
                content={displayAsPercent(dataObj.cumulative || 0)}
              />
            </Table.Cell>
            <Table.Cell textAlign="end">
              <TextTooltip
                text={
                  <AnimatedNumber
                    value={dataObj.tail || 0}
                    format={v => displayAsPercent(v, tailDecimals)}
                    persistKey={`${persistPrefix}-tail`}
                  />
                }
                content={displayAsPercent(dataObj.tail || 0)}
              />
            </Table.Cell>
          </Table.Row>
        );
      });

      return (
        <Box w="full" flex="1" minW={0} maxW={{ base: 'full', lg: '400px' }}>
          <Card.Root boxShadow="md" minW={0} w="full" maxW="full">
            <Card.Body p={1}>
              <Skeleton loading={!hasRoundData || !calculationsData.calculated}>
                <Table.Root size="sm" width="full" tableLayout="auto" interactive>
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeader>{title}</Table.ColumnHeader>
                      <Table.ColumnHeader>Probability</Table.ColumnHeader>
                      <Table.ColumnHeader>Cumulative</Table.ColumnHeader>
                      <Table.ColumnHeader>Tail</Table.ColumnHeader>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>{tableRows}</Table.Body>
                </Table.Root>
                {makeChart(title, data, probabilityDecimals)}
              </Skeleton>
            </Card.Body>
          </Card.Root>
        </Box>
      );
    },
    [calculationsData, winningBetBinary, hasRoundData, makeChart],
  );

  const oddsTable = useMemo(
    () => makeTable('Odds', calculationsData.payoutTables.odds),
    [makeTable, calculationsData.payoutTables.odds],
  );
  const winningsTable = useMemo(
    () => makeTable('Winnings', calculationsData.payoutTables.winnings),
    [makeTable, calculationsData.payoutTables.winnings],
  );

  return (
    <Stack
      direction={{ base: 'column', lg: 'row' }}
      align="start"
      justify="flex-start"
      w="full"
      minW={0}
      px={2}
      pb={2}
    >
      {oddsTable}
      {winningsTable}
    </Stack>
  );
});

PayoutCharts.displayName = 'PayoutCharts';

export default PayoutCharts;

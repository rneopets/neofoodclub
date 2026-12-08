import {
  Badge,
  Box,
  Center,
  Stack,
  Text,
  Heading,
  Separator,
  Link,
  Container,
  SimpleGrid,
  TextProps,
  Image,
  HStack,
  BoxProps,
} from '@chakra-ui/react';
import * as React from 'react';
import {
  FaBook,
  FaClipboardList,
  FaClockRotateLeft,
  FaCoins,
  FaGithub,
  FaGlobe,
  FaPenToSquare,
  FaPuzzlePiece,
  FaTrophy,
} from 'react-icons/fa6';

import { useHelpGuide } from './components/help/HelpGuideProvider';
import { GitCommit } from './components/ui/GitCommit';
import NeopointIcon from './images/np-icon.svg';
import { useSelectedRound, useCurrentBet, useAllBets, useAllBetAmounts } from './stores';
import { useUserscriptModalStore } from './stores/userscriptModalStore';
import { makeBetURL } from './util';

// Dev mode is an easter-egg-gated toolset (11 modals, shiki-based JSON viewer,
// react-scan toggle). Keep it out of the main bundle: the chunk only loads the
// first time the drawer is opened, and stays mounted afterwards so its internal
// modal state persists across open/close exactly like the old static import.
const DevModeDrawer = React.lazy(() =>
  import('./components/dev/DevModeDrawer').then(m => ({ default: m.DevModeDrawer })),
);

interface LogoProps {
  rotation: number;
}

const Logo: React.FC<LogoProps> = ({ rotation }) => (
  <HStack>
    <Image
      src={NeopointIcon}
      alt="Neopoint Icon"
      height="1.5em"
      width="1.5em"
      fit="contain"
      transition="transform 0.5s ease"
      transform={`rotate(${rotation}deg)`}
    />
    <Heading>NeoFoodClub</Heading>
  </HStack>
);

interface ListHeaderProps extends TextProps {
  children: React.ReactNode;
}

const ListHeader: React.FC<ListHeaderProps> = ({ children, ...props }) => (
  <Text fontWeight={'500'} fontSize={'lg'} mb={2} {...props}>
    {children}
  </Text>
);

type FooterLinkProps = React.ComponentProps<typeof Link> & {
  icon: React.ElementType;
  children: React.ReactNode;
};

const FooterLink: React.FC<FooterLinkProps> = ({ icon: IconComponent, children, ...linkProps }) => (
  <Link {...linkProps}>
    <HStack gap="2">
      <Box as={IconComponent} flexShrink={0} fontSize="1em" aria-hidden />
      <span>{children}</span>
    </HStack>
  </Link>
);

const KoFiButton: React.FC = () => (
  <Link href="https://ko-fi.com/dice" target="_blank" rel="noopener noreferrer">
    <img
      height="36"
      style={{ border: '0px', height: '36px' }}
      src="https://storage.ko-fi.com/cdn/kofi1.png?v=3"
      alt="Buy Me a Coffee at ko-fi.com"
    />
  </Link>
);

type FooterProps = BoxProps;

const Footer: React.FC<FooterProps> = props => {
  const { openHelpGuide } = useHelpGuide();
  const openUserscriptModal = useUserscriptModalStore(state => state.open);
  const [isDevModeOpen, setIsDevModeOpen] = React.useState(false);
  const [devDrawerMounted, setDevDrawerMounted] = React.useState(false);
  const [, setClickCount] = React.useState(0);
  const [rotation, setRotation] = React.useState(0);
  const clickTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasOpenedBefore = React.useRef<boolean>(
    typeof localStorage !== 'undefined' && localStorage.getItem('devModeOpened') === 'true',
  );

  const currentSelectedRound = useSelectedRound();
  const currentBet = useCurrentBet();
  const allBets = useAllBets();
  const allBetAmounts = useAllBetAmounts();

  const isProductionHost = React.useMemo(() => {
    const host = window.location.hostname;
    return host === 'neofood.club' || host === 'www.neofood.club';
  }, []);

  const currentYear = new Date().getFullYear();

  const classicHref = React.useMemo(() => {
    const baseUrl = 'https://foodclub.neocities.org';

    if (!currentSelectedRound) {
      return baseUrl;
    }

    const betPathHash = makeBetURL(
      currentSelectedRound,
      allBets.get(currentBet),
      allBetAmounts.get(currentBet),
      true,
    );
    return `${baseUrl}${betPathHash}`;
  }, [currentSelectedRound, currentBet, allBets, allBetAmounts]);

  const productionHref = React.useMemo(() => {
    const baseUrl = 'https://neofood.club';

    if (!currentSelectedRound) {
      return baseUrl;
    }

    const betPathHash = makeBetURL(
      currentSelectedRound,
      allBets.get(currentBet),
      allBetAmounts.get(currentBet),
      true,
    );
    return `${baseUrl}${betPathHash}`;
  }, [currentSelectedRound, currentBet, allBets, allBetAmounts]);

  const handleLogoClick = React.useCallback(() => {
    // Trigger spin animation - increment rotation by 360 degrees
    setRotation(prev => prev + 360);

    // If dev mode was opened before, open on first click
    if (hasOpenedBefore.current) {
      setIsDevModeOpen(true);
      return;
    }

    setClickCount(prev => {
      const newCount = prev + 1;

      // Clear existing timeout
      if (clickTimeoutRef.current) {
        clearTimeout(clickTimeoutRef.current);
      }

      // Reset click count after 2 seconds of no clicks
      clickTimeoutRef.current = setTimeout(() => {
        setClickCount(0);
      }, 2000);

      // Open dev mode on 5th click
      if (newCount >= 5) {
        setIsDevModeOpen(true);
        setClickCount(0);
        if (clickTimeoutRef.current) {
          clearTimeout(clickTimeoutRef.current);
        }
        // Mark that dev mode has been opened
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('devModeOpened', 'true');
          hasOpenedBefore.current = true;
        }
      }

      return newCount;
    });
  }, []);

  // Keep the lazy drawer mounted after its first open so reopening it doesn't
  // remount (and reset) its internal modal state.
  React.useEffect(() => {
    if (isDevModeOpen) {
      setDevDrawerMounted(true);
    }
  }, [isDevModeOpen]);

  // Cleanup timeout on unmount
  React.useEffect(
    () => (): void => {
      if (clickTimeoutRef.current) {
        clearTimeout(clickTimeoutRef.current);
      }
    },
    [],
  );

  return (
    <>
      <Separator />
      <Box bg="bg.subtle" color="fg.muted" {...props}>
        <Container as={Stack} maxW={'6xl'} py={10}>
          <SimpleGrid columns={{ base: 1, sm: 2, md: 3 }} gap={8}>
            <Stack align={'flex-start'}>
              <ListHeader>Food Club Links</ListHeader>
              <FooterLink
                icon={FaPenToSquare}
                href="https://www.neopets.com/pirates/foodclub.phtml?tab=bet"
                target="_blank"
                rel="noopener noreferrer"
              >
                Place Bets
              </FooterLink>
              <FooterLink
                icon={FaClipboardList}
                href="https://www.neopets.com/pirates/foodclub.phtml?tab=current"
                target="_blank"
                rel="noopener noreferrer"
              >
                Current Bets
              </FooterLink>
              <FooterLink
                icon={FaCoins}
                href="https://www.neopets.com/pirates/foodclub.phtml?tab=collect"
                target="_blank"
                rel="noopener noreferrer"
              >
                Collect Winnings
              </FooterLink>
              <FooterLink
                icon={FaTrophy}
                href="https://www.neopets.com/gamescores.phtml?game_id=88"
                target="_blank"
                rel="noopener noreferrer"
              >
                High Score List
              </FooterLink>
            </Stack>

            <Stack align={'flex-start'}>
              <ListHeader>NeoFoodClub Stuff</ListHeader>
              <FooterLink
                as="button"
                type="button"
                icon={FaBook}
                onClick={() => openHelpGuide()}
                data-testid="help-guide-footer-link"
              >
                Help Guide{' '}
                <Badge colorPalette="cyan" variant="subtle" size="sm" rounded="full">
                  New
                </Badge>
              </FooterLink>
              <FooterLink
                as="button"
                type="button"
                icon={FaPuzzlePiece}
                onClick={openUserscriptModal}
                data-testid="userscript-footer-link"
              >
                Bet Userscript{' '}
                <Badge colorPalette="cyan" variant="subtle" size="sm" rounded="full">
                  New
                </Badge>
              </FooterLink>
              <FooterLink
                icon={FaClockRotateLeft}
                href={classicHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                Classic NeoFoodClub
              </FooterLink>
              <FooterLink
                icon={FaGithub}
                href="https://github.com/rneopets/neofoodclub"
                target="_blank"
                rel="noopener noreferrer"
              >
                Source Code
              </FooterLink>
              {!isProductionHost && (
                <FooterLink
                  icon={FaGlobe}
                  href={productionHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Production Site
                </FooterLink>
              )}
            </Stack>

            <Stack align={'flex-start'}>
              <ListHeader>Support us</ListHeader>
              <KoFiButton />
            </Stack>
          </SimpleGrid>
        </Container>
        <Box py={10}>
          <HStack>
            <Separator flex="1" />
            <Box
              onClick={handleLogoClick}
              cursor="pointer"
              userSelect="none"
              data-testid="footer-logo"
            >
              <Logo rotation={rotation} />
            </Box>
            <Separator flex="1" />
          </HStack>
          <Text pt={6} fontSize={'sm'} textAlign={'center'}>
            Website, design, and code &copy; neofood.club
            <br />
            This is an unofficial Neopets fansite with no affiliation/endorsement with Neopets.
            <br /> Images/Names &copy; 2000-{currentYear} Neopets, Inc. All rights reserved. Used
            With Permission.
          </Text>
          <Center mt={3}>
            <GitCommit />
          </Center>
        </Box>
      </Box>
      {devDrawerMounted && (
        <React.Suspense fallback={null}>
          <DevModeDrawer isOpen={isDevModeOpen} onClose={() => setIsDevModeOpen(false)} />
        </React.Suspense>
      )}
    </>
  );
};

export default Footer;

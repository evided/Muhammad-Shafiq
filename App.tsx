/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React from 'react';
import { useState, ChangeEvent } from 'react';
import { motion, AnimatePresence, Variants } from 'framer-motion';
import { generateCulturalImage, POSES, CAMERA_SHOTS, LIGHTING_STYLES } from './services/geminiService';
import Footer from './components/Footer';
import JSZip from 'jszip';

type ImageStatus = 'pending' | 'done' | 'error';
interface GeneratedImage {
    status: ImageStatus;
    url?: string;
    error?: string;
}

const primaryButtonClasses = "font-inter text-lg text-center text-white bg-[#ff0066] py-3 px-8 rounded-md transform transition-all duration-300 hover:scale-105 hover:bg-[#e6005c] shadow-lg hover:shadow-[#ff0066]/40 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:hover:shadow-none";
const secondaryButtonClasses = "font-inter text-lg text-center text-white bg-white/10 backdrop-blur-sm border border-white/50 py-3 px-8 rounded-md transform transition-all duration-300 hover:scale-105 hover:bg-white hover:text-black";

const containerVariants: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
    exit: { opacity: 0, y: -20, transition: { duration: 0.3, ease: 'easeIn' } }
};

/** A simple sleep utility. */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Shuffles an array and returns a new shuffled array. */
// FIX: Added a trailing comma to the generic type parameter <T> to disambiguate from a JSX tag in a .tsx file.
const shuffleArray = <T,>(array: T[]): T[] => {
    const newArr = [...array];
    for (let i = newArr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
    }
    return newArr;
};

/** Selects a random element from an array. */
// FIX: Added a trailing comma to the generic type parameter <T> to disambiguate from a JSX tag in a .tsx file.
const getRandomElement = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];


const LoadingSpinner = () => (
    <div className="flex flex-col items-center justify-center gap-4 text-center h-full">
        <svg className="animate-spin h-12 w-12 text-[#ff0066]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
    </div>
);

const ErrorDisplay = ({ message }: { message?: string }) => (
    <div className="w-full h-full bg-red-900/20 border-2 border-red-500/50 rounded-lg flex flex-col items-center justify-center p-4 text-center">
         <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-red-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="font-inter font-bold text-red-300 text-base mb-1">Failed</p>
        <p className="font-inter text-neutral-400 text-xs leading-tight">
            Could not create image.
        </p>
        {message && <p className="text-xs text-neutral-500 mt-2 w-full truncate" title={message}>Error: {message}</p>}
    </div>
);

function App() {
    const [uploadedImage, setUploadedImage] = useState<string | null>(null);
    const [country, setCountry] = useState<string>(() => localStorage.getItem('lastCountry') || '');
    const [specialInstructions, setSpecialInstructions] = useState<string>(() => localStorage.getItem('lastSpecialInstructions') || '');
    const [generatedImages, setGeneratedImages] = useState<GeneratedImage[] | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isZipping, setIsZipping] = useState<boolean>(false);
    const [appState, setAppState] = useState<'idle' | 'image-uploaded' | 'generating' | 'results-shown'>('idle');

    const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const reader = new FileReader();
            reader.onloadend = () => {
                setUploadedImage(reader.result as string);
                setAppState('image-uploaded');
                setGeneratedImages(null);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleGenerateClick = async () => {
        if (!uploadedImage || !country) return;
        
        localStorage.setItem('lastCountry', country);
        localStorage.setItem('lastSpecialInstructions', specialInstructions);

        setIsLoading(true);
        setAppState('generating');
        setGeneratedImages(Array(6).fill({ status: 'pending' }));
        
        const shuffledPoses = shuffleArray(POSES);
        const shuffledCameraShots = shuffleArray(CAMERA_SHOTS);
        const shuffledLighting = shuffleArray(LIGHTING_STYLES);

        const generationPromises = Array(6).fill(null).map(async (_, index) => {
            // Stagger requests by 250ms each to avoid hitting rate limits
            await sleep(index * 250); 
            const directives = {
                pose: shuffledPoses[index % shuffledPoses.length],
                cameraShot: shuffledCameraShots[index % shuffledCameraShots.length],
                lighting: shuffledLighting[index % shuffledLighting.length],
            };
            return generateCulturalImage(uploadedImage, country, specialInstructions, directives);
        });

        const results = await Promise.allSettled(generationPromises);
        
        const finalImages = results.map(result => {
            if (result.status === 'fulfilled') {
                return { status: 'done' as ImageStatus, url: result.value };
            } else {
                const errorMessage = result.reason instanceof Error ? result.reason.message : "An unknown error occurred.";
                console.error(`A generation failed:`, result.reason);
                return { status: 'error' as ImageStatus, error: errorMessage };
            }
        });

        setGeneratedImages(finalImages);
        setIsLoading(false);
        setAppState('results-shown');
    };

    const handleRegenerateImage = async (indexToRegen: number) => {
        if (!uploadedImage || !country) return;

        setGeneratedImages(prevImages => {
            if (!prevImages) return null;
            const newImages = [...prevImages];
            newImages[indexToRegen] = { status: 'pending' };
            return newImages;
        });

        try {
            const directives = {
                pose: getRandomElement(POSES),
                cameraShot: getRandomElement(CAMERA_SHOTS),
                lighting: getRandomElement(LIGHTING_STYLES),
            };
            const newImageUrl = await generateCulturalImage(uploadedImage, country, specialInstructions, directives);
            setGeneratedImages(prevImages => {
                if (!prevImages) return null;
                const newImages = [...prevImages];
                newImages[indexToRegen] = { status: 'done', url: newImageUrl };
                return newImages;
            });
        } catch (error) {
            console.error(`Regeneration failed for index ${indexToRegen}:`, error);
            const errorMessage = error instanceof Error ? error.message : "An unknown error occurred.";
            setGeneratedImages(prevImages => {
                if (!prevImages) return null;
                const newImages = [...prevImages];
                newImages[indexToRegen] = { status: 'error', error: errorMessage };
                return newImages;
            });
        }
    };
    
    const handleReset = () => {
        setUploadedImage(null);
        setGeneratedImages(null);
        setAppState('idle');
    };

    const handleDownloadImage = (url: string | undefined, index: number) => {
        if (url) {
            const link = document.createElement('a');
            link.href = url;
            link.download = `cultural-canvas-${country.toLowerCase().replace(/\s+/g, '-')}-${index + 1}.jpg`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }
    };

    const handleDownloadAll = async () => {
        const imagesToZip = generatedImages?.filter(img => img.status === 'done' && img.url);
        if (!imagesToZip || imagesToZip.length === 0) return;

        setIsZipping(true);
        try {
            const zip = new JSZip();
            const imagePromises = imagesToZip.map(async (image, index) => {
                if (image.url) {
                    const response = await fetch(image.url);
                    const blob = await response.blob();
                    const fileName = `cultural-canvas-${country.toLowerCase().replace(/\s+/g, '-')}-${index + 1}.jpg`;
                    zip.file(fileName, blob);
                }
            });

            await Promise.all(imagePromises);

            const zipBlob = await zip.generateAsync({ type: "blob" });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(zipBlob);
            link.download = `msb-cultural-canvas-collection.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);
        } catch (error) {
            console.error("Failed to create zip file:", error);
        } finally {
            setIsZipping(false);
        }
    };

    const ResultCard = ({ image, index }: { image: GeneratedImage, index: number }) => (
        <div className="aspect-square bg-neutral-900/50 rounded-lg overflow-hidden relative group shadow-lg">
            {image.status === 'pending' && <LoadingSpinner />}
            {image.status === 'error' && <ErrorDisplay message={image.error} />}
            {image.status === 'done' && image.url && (
                <>
                    <img src={image.url} alt={`Generated portrait ${index + 1} for ${country}`} className="w-full h-full object-cover"/>
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                        <button 
                            onClick={() => handleDownloadImage(image.url, index)}
                            className="p-3 bg-black/50 rounded-full text-white hover:bg-[#ff0066] transform transition-all hover:scale-110 focus:outline-none focus:ring-2 focus:ring-white"
                            aria-label={`Download image ${index + 1}`}
                        >
                             <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                            </svg>
                        </button>
                        <button
                            onClick={() => handleRegenerateImage(index)}
                            className="p-3 bg-black/50 rounded-full text-white hover:bg-[#ff0066] transform transition-all hover:scale-110 focus:outline-none focus:ring-2 focus:ring-white"
                            aria-label={`Regenerate image ${index + 1}`}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.899 2.186l-1.42.71a5.002 5.002 0 00-8.479-1.554H10a1 1 0 110 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm12 14a1 1 0 01-1-1v-2.101a7.002 7.002 0 01-11.899-2.186l1.42-.71a5.002 5.002 0 008.479 1.554H10a1 1 0 110-2h6a1 1 0 011 1v6a1 1 0 01-1 1z" clipRule="evenodd" />
                            </svg>
                        </button>
                    </div>
                </>
            )}
        </div>
    );

    const containerMaxWidth = appState === 'results-shown' ? 'max-w-3xl' : 'max-w-xl';

    return (
        <main className="bg-black text-neutral-200 min-h-screen w-full flex flex-col items-center justify-center p-4 pb-24 overflow-hidden relative font-inter">
            <div className="absolute top-0 left-0 w-full h-full bg-grid-white/[0.05]"></div>
            
            <div className={`z-10 flex flex-col items-center justify-center w-full h-full flex-1 min-h-0 transition-all duration-500 ${containerMaxWidth}`}>
                <div className="text-center mb-12">
                    <h1 className="text-6xl md:text-8xl font-playfair font-bold text-neutral-100">MSB Cultural Canvas</h1>
                    <p className="text-neutral-300 mt-3 text-lg tracking-wide">See yourself in the traditional attire of the world.</p>
                </div>

                <AnimatePresence mode="wait">
                    {appState === 'idle' && (
                        <motion.div
                            key="idle"
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            exit="exit"
                            className="flex flex-col items-center"
                        >
                            <label htmlFor="file-upload" className="cursor-pointer group transform hover:scale-105 transition-transform duration-300 w-80 h-80">
                                <div className="w-full h-full border-2 border-dashed border-neutral-600 group-hover:border-[#ff0066] rounded-lg flex flex-col items-center justify-center bg-white/5 transition-colors duration-300">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4 text-neutral-500 group-hover:text-[#ff0066] transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                    </svg>
                                    <span className="font-inter text-xl text-neutral-400 group-hover:text-[#ff0066]">Upload Your Photo</span>
                                </div>
                            </label>
                            <input id="file-upload" type="file" className="hidden" accept="image/png, image/jpeg, image/webp" onChange={handleImageUpload} />
                            <p className="mt-8 text-neutral-500 text-center max-w-xs text-base">
                                Upload a clear, front-facing photo to begin.
                            </p>
                        </motion.div>
                    )}

                    {appState === 'image-uploaded' && uploadedImage && (
                        <motion.div
                            key="image-uploaded"
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            exit="exit"
                            className="flex flex-col items-center gap-6 w-full max-w-sm"
                        >
                            <img src={uploadedImage} alt="Uploaded" className="w-64 h-64 object-cover rounded-lg shadow-2xl"/>
                            <div className="w-full flex flex-col gap-4">
                                <input
                                    type="text"
                                    value={country}
                                    onChange={(e) => setCountry(e.target.value)}
                                    placeholder="Enter a country (e.g., Japan)"
                                    className="w-full text-center bg-neutral-800/50 border border-neutral-700 rounded-md p-3 text-lg placeholder:text-neutral-500 focus:ring-2 focus:ring-[#ff0066] focus:border-[#ff0066] outline-none transition-all"
                                    aria-label="Country Name"
                                />
                                <input
                                    type="text"
                                    value={specialInstructions}
                                    onChange={(e) => setSpecialInstructions(e.target.value)}
                                    placeholder="Special instructions (e.g., add a hat)"
                                    className="w-full text-center bg-neutral-800/50 border border-neutral-700 rounded-md p-3 text-lg placeholder:text-neutral-500 focus:ring-2 focus:ring-[#ff0066] focus:border-[#ff0066] outline-none transition-all"
                                    aria-label="Special Instructions"
                                />
                            </div>
                             <div className="flex items-center gap-4 mt-2">
                                <button onClick={handleReset} className={secondaryButtonClasses}>
                                    Change Photo
                                </button>
                                <button onClick={handleGenerateClick} disabled={!country.trim() || isLoading} className={primaryButtonClasses}>
                                    Generate
                                </button>
                             </div>
                        </motion.div>
                    )}

                    {appState === 'generating' && (
                        <motion.div
                            key="generating"
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            exit="exit"
                            className="flex flex-col items-center justify-center gap-4 text-center"
                        >
                             <svg className="animate-spin h-12 w-12 text-[#ff0066]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            <p className="font-inter text-neutral-300 text-lg">Crafting your cultural portraits...</p>
                            <p className="font-inter text-neutral-500 text-sm">Generating 6 images. This may take a few moments.</p>
                        </motion.div>
                    )}

                    {appState === 'results-shown' && generatedImages && (
                         <motion.div
                            key="results-shown"
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            exit="exit"
                            className="flex flex-col items-center gap-6 w-full"
                        >
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 w-full">
                                {generatedImages.map((image, index) => (
                                    <ResultCard key={index} image={image} index={index} />
                                ))}
                            </div>
                            <p className="font-inter text-neutral-400 text-lg">Your portraits from {country}.</p>
                            <div className="flex items-center gap-4 mt-2">
                                <button onClick={handleReset} className={secondaryButtonClasses}>
                                    Start Over
                                </button>
                                <button onClick={handleDownloadAll} disabled={isZipping || !generatedImages.some(i => i.status === 'done')} className={primaryButtonClasses}>
                                    {isZipping ? 'Zipping...' : 'Save All'}
                                </button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            <Footer />
        </main>
    );
}

export default App;
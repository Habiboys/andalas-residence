import { useEffect, useRef, useState } from 'react';
import type {
    Circle,
    CircleMarker,
    LeafletMouseEvent,
    Map as LeafletMap,
    Marker,
} from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Props = {
    latitude: number;
    longitude: number;
    radius: number;
    accuracy?: number;
    interactive?: boolean;
    onSelectLocation?: (latitude: number, longitude: number) => void;
    heightClass?: string;
    helperText?: string;
};

export default function AttendanceMap({
    latitude,
    longitude,
    radius,
    accuracy,
    interactive = false,
    onSelectLocation,
    heightClass = 'h-64',
    helperText,
}: Props) {
    const container = useRef<HTMLDivElement>(null);
    const mapRef = useRef<LeafletMap | null>(null);
    const markerRef = useRef<Marker | CircleMarker | null>(null);
    const boundaryRef = useRef<Circle | null>(null);
    const uncertaintyRef = useRef<Circle | null>(null);
    const onSelectRef = useRef(onSelectLocation);
    const hasAutoFitRef = useRef(false);
    const [error, setError] = useState('');

    useEffect(() => {
        onSelectRef.current = onSelectLocation;
    }, [onSelectLocation]);

    useEffect(() => {
        if (!container.current) return;
        const element = container.current;
        let cancelled = false;
        let map: LeafletMap | undefined;
        let resize: ResizeObserver | undefined;
        hasAutoFitRef.current = false;
        setError('');

        void import('leaflet')
            .then((L) => {
                if (cancelled) return;
                map = L.map(element, {
                    scrollWheelZoom: true,
                    touchZoom: true,
                    doubleClickZoom: !interactive,
                }).setView([latitude, longitude], 17);
                mapRef.current = map;

                const currentMap = map;
                const boundary = L.circle([latitude, longitude], {
                    radius: Math.max(1, radius),
                    color: '#059669',
                    weight: 2,
                    fillColor: '#10b981',
                    fillOpacity: 0.14,
                }).addTo(currentMap);
                boundaryRef.current = boundary;

                if (
                    accuracy !== undefined &&
                    Number.isFinite(accuracy) &&
                    accuracy > 0
                ) {
                    uncertaintyRef.current = L.circle([latitude, longitude], {
                        radius: accuracy,
                        color: '#f59e0b',
                        dashArray: '5 5',
                        weight: 2,
                        fillOpacity: 0.05,
                    }).addTo(currentMap);
                }

                if (interactive) {
                    const pinIcon = L.divIcon({
                        className: 'andalas-map-pin',
                        html: `<div style="position:relative;width:28px;height:36px;display:flex;align-items:center;justify-content:center;">
                            <svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35));">
                                <path d="M14 0C6.268 0 0 6.268 0 14c0 9.625 14 22 14 22s14-12.375 14-22C28 6.268 21.732 0 14 0z" fill="#2563eb"/>
                                <circle cx="14" cy="14" r="5.5" fill="#ffffff"/>
                            </svg>
                        </div>`,
                        iconSize: [28, 36],
                        iconAnchor: [14, 36],
                    });
                    const pin = L.marker([latitude, longitude], {
                        icon: pinIcon,
                        draggable: true,
                    })
                        .addTo(currentMap)
                        .bindTooltip('Geser atau klik peta untuk pilih lokasi');
                    pin.on('dragend', () => {
                        const pos = pin.getLatLng();
                        onSelectRef.current?.(
                            Number(pos.lat.toFixed(7)),
                            Number(pos.lng.toFixed(7)),
                        );
                    });
                    markerRef.current = pin;

                    currentMap.on('click', (event: LeafletMouseEvent) => {
                        const { lat, lng } = event.latlng;
                        onSelectRef.current?.(
                            Number(lat.toFixed(7)),
                            Number(lng.toFixed(7)),
                        );
                    });
                } else {
                    markerRef.current = L.circleMarker([latitude, longitude], {
                        radius: 6,
                        color: 'white',
                        weight: 2,
                        fillColor: '#2563eb',
                        fillOpacity: 1,
                    })
                        .addTo(currentMap)
                        .bindTooltip('Titik lokasi absensi');
                }

                const bounds = boundary.getBounds();
                if (uncertaintyRef.current) {
                    bounds.extend(uncertaintyRef.current.getBounds());
                }
                currentMap.fitBounds(bounds.pad(0.35), { maxZoom: 18 });
                hasAutoFitRef.current = true;

                resize = new ResizeObserver(() => currentMap.invalidateSize());
                resize.observe(element);

                const google = L.tileLayer(
                    'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
                    {
                        maxZoom: 20,
                        attribution:
                            '&copy; <a href="https://maps.google.com/">Google Maps</a>',
                    },
                ).addTo(currentMap);
                google.once('tileerror', () => {
                    if (cancelled) return;
                    currentMap.removeLayer(google);
                    L.tileLayer(
                        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                        {
                            maxZoom: 19,
                            attribution:
                                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
                        },
                    )
                        .addTo(currentMap)
                        .once('tileerror', () => {
                            if (!cancelled)
                                setError(
                                    'Peta belum dapat dimuat. Periksa koneksi internet. Koordinat tetap digunakan.',
                                );
                        });
                    setError(
                        'Layer Google Maps tidak tersedia; menampilkan OpenStreetMap.',
                    );
                });
            })
            .catch(() => {
                if (!cancelled)
                    setError(
                        'Peta belum dapat dimuat. Periksa koneksi internet.',
                    );
            });

        return () => {
            cancelled = true;
            resize?.disconnect();
            map?.remove();
            mapRef.current = null;
            markerRef.current = null;
            boundaryRef.current = null;
            uncertaintyRef.current = null;
        };
        // Only recreate Leaflet instance when interactive mode toggles.
        // Coordinate / radius updates happen smoothly in the effect below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [interactive]);

    useEffect(() => {
        const map = mapRef.current;
        const marker = markerRef.current;
        const boundary = boundaryRef.current;
        if (!map || !marker || !boundary) return;

        const nextLatLng: [number, number] = [latitude, longitude];
        marker.setLatLng(nextLatLng);
        boundary.setLatLng(nextLatLng);
        boundary.setRadius(Math.max(1, radius));

        if (
            accuracy !== undefined &&
            Number.isFinite(accuracy) &&
            accuracy > 0
        ) {
            if (uncertaintyRef.current) {
                uncertaintyRef.current.setLatLng(nextLatLng);
                uncertaintyRef.current.setRadius(accuracy);
            } else {
                void import('leaflet').then((L) => {
                    if (!mapRef.current || uncertaintyRef.current) return;
                    uncertaintyRef.current = L.circle(nextLatLng, {
                        radius: accuracy,
                        color: '#f59e0b',
                        dashArray: '5 5',
                        weight: 2,
                        fillOpacity: 0.05,
                    }).addTo(mapRef.current);
                });
            }
        } else if (uncertaintyRef.current) {
            map.removeLayer(uncertaintyRef.current);
            uncertaintyRef.current = null;
        }

        const currentCenter = map.getCenter();
        const dist = map.distance(currentCenter, nextLatLng);
        if (!hasAutoFitRef.current || dist > Math.max(radius * 2, 150)) {
            map.panTo(nextLatLng, { animate: true });
            hasAutoFitRef.current = true;
        }
    }, [latitude, longitude, radius, accuracy]);

    return (
        <div className="space-y-1.5">
            <div
                ref={container}
                className={`border-base-300 relative isolate z-0 ${heightClass} w-full overflow-hidden rounded-xl border ${interactive ? 'cursor-crosshair' : ''}`}
                role="region"
                aria-label="Peta lokasi GPS dan radius absensi"
            />
            {helperText !== undefined ? (
                helperText ? (
                    <p className="text-base-content/60 text-xs italic">
                        {helperText}
                    </p>
                ) : null
            ) : (
                <p className="text-base-content/70 text-xs">
                    Garis utuh: radius absensi {radius} m.{' '}
                    {accuracy !== undefined &&
                        accuracy > 0 &&
                        `Garis putus-putus: perkiraan akurasi GPS ±${Math.round(accuracy)} m. `}
                    {interactive
                        ? 'Atau klik/tap pada peta di atas untuk memilih lokasi secara manual. Scroll atau cubit untuk zoom.'
                        : 'Scroll atau cubit peta untuk memperbesar/memperkecil.'}
                </p>
            )}
            {error && (
                <p role="status" className="text-warning text-xs">
                    {error}
                </p>
            )}
        </div>
    );
}
